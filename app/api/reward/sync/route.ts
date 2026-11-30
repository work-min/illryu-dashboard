import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { loadRewardSheet } from '@/lib/reward-sheets'

const ILLRYU_SHEET_ID = process.env.GOOGLE_SPREADSHEET_ID!
const J2LAB_SHEET_ID = process.env.GOOGLE_J2LAB_SPREADSHEET_ID || '1EIhahq4aNB5Lik9mp9owDi509S01XWg7HBdE2lUgHh4'

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization')
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!accessToken) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 })

  const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  const { data: userData, error: authError } = await auth.auth.getUser(accessToken)
  if (authError || !userData.user) return NextResponse.json({ error: '로그인 세션이 만료되었습니다.' }, { status: 401 })

  const business = new URL(request.url).searchParams.get('business')
  if (business !== 'illryu' && business !== 'j2lab') {
    return NextResponse.json({ error: '동기화할 사업자를 선택해주세요.' }, { status: 400 })
  }

  try {
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
      }
    )
    const rows = await loadRewardSheet(business === 'illryu' ? ILLRYU_SHEET_ID : J2LAB_SHEET_ID, business)
    const { error: deleteError } = await admin.from('reward_transactions').delete().eq('business', business)
    if (deleteError) throw deleteError
    for (let i = 0; i < rows.length; i += 500) {
      const batch = rows.slice(i, i + 500).map(row => ({
        business,
        date: row.date,
        year: row.year,
        month: row.month,
        day: row.day,
        week: row.week,
        category: row.category,
        manager: row.manager,
        product: row.product,
        sales: row.sales,
        purchase: row.purchase,
        slots: row.slots,
        source_row_key: row.sourceRowKey,
      }))
      const { error } = await admin.from('reward_transactions').insert(batch)
      if (error) throw error
    }
    await admin.from('reward_sync_status').upsert({
      business,
      synced_at: new Date().toISOString(),
      row_count: rows.length,
    })
    return NextResponse.json({ count: rows.length, syncedAt: new Date().toISOString() })
  } catch (error) {
    console.error('reward sync error:', error)
    const message = error instanceof Error ? error.message : '동기화에 실패했습니다.'
    const missingTable = message.includes('reward_transactions') || message.includes('Could not find')
    return NextResponse.json({
      error: missingTable
        ? '리워드 테이블이 아직 없습니다. Supabase에서 005_reward.sql 마이그레이션을 먼저 실행해주세요.'
        : message,
    }, { status: missingTable ? 503 : 500 })
  }
}
