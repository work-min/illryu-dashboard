export type RewardSheetRow = {
  date: string
  year: number
  month: number
  day: number
  week: string
  category: string
  manager: string
  product: string
  sales: number
  purchase: number
  slots: number
  sourceRowKey: string
}

function b64url(value: string) {
  return Buffer.from(value).toString('base64url')
}

async function getAccessToken() {
  const encoded = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim()
  if (!encoded) throw new Error('Google 서비스 계정 설정이 없습니다.')
  const sa = JSON.parse(Buffer.from(encoded, 'base64').toString('utf-8'))
  const pemBody = String(sa.private_key)
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\\n/g, '')
    .replace(/\n/g, '')
    .replace(/\r/g, '')
    .replace(/\s/g, '')
  const privateKey = await crypto.subtle.importKey(
    'pkcs8', Buffer.from(pemBody, 'base64'),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']
  )
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  }))
  const sigInput = `${header}.${payload}`
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, Buffer.from(sigInput))
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${sigInput}.${Buffer.from(sig).toString('base64url')}`,
    }),
  })
  const data = await response.json()
  if (!response.ok || !data.access_token) throw new Error('Google 인증 토큰 발급 실패')
  return data.access_token
}

export function koreanWeek(dateStr: string) {
  const date = new Date(`${dateStr}T12:00:00`)
  const first = new Date(date.getFullYear(), date.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7
  return `${Math.ceil((date.getDate() + offset) / 7)}주차`
}

function parseNumber(value: unknown) {
  if (!value) return 0
  const n = Number.parseFloat(String(value).replace(/[,%\s"]/g, '').replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}

function parseDate(raw: unknown) {
  const value = String(raw || '').trim()
  const match = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`
  const korean = value.match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/)
  if (korean) return `${korean[1]}-${korean[2].padStart(2, '0')}-${korean[3].padStart(2, '0')}`
  const mdy = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (mdy) {
    const year = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3]
    return `${year}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`
  }
  const md = value.match(/^(\d{1,2})\/(\d{1,2})$/)
  if (md) {
    const year = new Date().getFullYear()
    return `${year}-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`
  }
  return null
}

export async function loadRewardSheet(spreadsheetId: string, business: 'illryu' | 'j2lab') {
  const token = await getAccessToken()
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent('리스트!A:R')}`
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error?.message || '리워드 시트 조회에 실패했습니다.')
  const rows: string[][] = (data.values || []).map((row: unknown[]) => row.map(String))
  const productName = '로직맥스'
  const result: RewardSheetRow[] = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const date = parseDate(row[2])
    const product = String(row[9] || '').trim()
    const normalizedProduct = product.replace(/\s/g, '')
    if (!date || normalizedProduct !== productName) continue
    const categoryRaw = String(row[3] || '').trim().replace(/\s/g, '')
    const categoryMap: Record<string, string> = {
      접수: '접수',
      접수형: '접수',
      보장: '보장',
      보장형: '보장',
      관리: '관리',
      관리형: '관리',
      테스트: '테스트',
    }
    const category = categoryMap[categoryRaw]
    if (!category) continue
    const slots = Math.max(0, Math.round(parseNumber(row[17])))
    const d = new Date(`${date}T12:00:00`)
    const isTest = category === '테스트'
    result.push({
      date,
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      week: koreanWeek(date),
      category,
      manager: String(row[5] || '').trim(),
      product,
      sales: isTest ? 0 : Math.round(parseNumber(row[12])),
      purchase: isTest ? 0 : Math.round(parseNumber(row[13])),
      slots,
      sourceRowKey: `${i + 1}`,
    })
  }
  return result
}
