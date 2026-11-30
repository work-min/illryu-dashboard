'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'

type RewardRow = {
  id: string
  business: 'illryu' | 'j2lab'
  date: string
  year: number
  month: number
  day: number
  week: string
  category: '접수' | '보장' | '관리' | '테스트'
  manager: string
  sales: number
  purchase: number
  slots: number
}
type Expense = {
  id: string
  expense_date: string
  payer_business: 'illryu' | 'j2lab' | 'shared'
  usage_type: '공동' | '사업자별'
  item: string
  amount: number
  note: string
}
type Rate = {
  id: string
  business: 'illryu' | 'j2lab'
  manager: string
  rate: number
  effective_from: string
}

const fmt = (n: number) => Math.round(n || 0).toLocaleString('ko-KR')
const fmtWon = (n: number) => `${fmt(n)}원`
const businessLabel = (b: string) => b === 'illryu' ? '일류기획' : b === 'j2lab' ? '제이투랩' : '합계'
const colors = ['#7c3aed', '#0ea5e9', '#f59e0b', '#10b981']

function kstDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date)
}

function monthDates() {
  const today = kstDate()
  const [year, month] = today.split('-').map(Number)
  const first = `${year}-${String(month).padStart(2, '0')}-01`
  const yesterday = new Date(`${today}T12:00:00`)
  yesterday.setDate(yesterday.getDate() - 1)
  return { first, yesterday: kstDate(yesterday), today }
}

export default function RewardPage() {
  const router = useRouter()
  const [dark, setDark] = useState(false)
  const [userEmail, setUserEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [syncLoading, setSyncLoading] = useState(false)
  const [transactions, setTransactions] = useState<RewardRow[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [rates, setRates] = useState<Rate[]>([])
  const [syncStatus, setSyncStatus] = useState<Record<string, { synced_at: string; row_count: number }>>({})

  const [quick, setQuick] = useState<'yesterday' | 'month' | 'all'>('yesterday')
  const [business, setBusiness] = useState<'all' | 'illryu' | 'j2lab'>('all')
  const [manager, setManager] = useState('all')
  const [year, setYear] = useState(0)
  const [month, setMonth] = useState(0)
  const [week, setWeek] = useState('')
  const [day, setDay] = useState(0)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [expenseEditing, setExpenseEditing] = useState<Expense | null>(null)
  const [expenseForm, setExpenseForm] = useState({ expense_date: kstDate(), payer_business: 'shared' as Expense['payer_business'], usage_type: '공동' as Expense['usage_type'], item: '', amount: 0, note: '' })
  const [rateForm, setRateForm] = useState({ business: 'illryu' as Rate['business'], manager: '', rate: 40, effective_from: kstDate() })

  useEffect(() => {
    async function init() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/login'); return }
      setUserEmail(session.user.email || '')
      try {
        await loadData(session.access_token)
        setLoadError('')
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : '리워드 데이터를 불러오지 못했습니다.')
      }
      setLoading(false)
    }
    void init()
  }, [router])

  const loadData = useCallback(async (token: string) => {
    const res = await fetch('/api/reward/data', { headers: { Authorization: `Bearer ${token}` } })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error || '데이터 조회에 실패했습니다.')
    setTransactions(json.transactions || [])
    setExpenses(json.expenses || [])
    setRates(json.rates || [])
    setSyncStatus(Object.fromEntries((json.sync || []).map((s: { business: string; synced_at: string; row_count: number }) => [s.business, s])))
  }, [])

  async function getToken() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('로그인이 필요합니다.')
    return session.access_token
  }

  async function syncBusiness(target: 'illryu' | 'j2lab') {
    setSyncLoading(true)
    try {
      const token = await getToken()
      const res = await fetch(`/api/reward/sync?business=${target}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      await loadData(token)
      alert(`✅ ${businessLabel(target)} 동기화 완료 (${json.count}건)`)
    } catch (error) {
      alert(`동기화 실패: ${String(error)}`)
    } finally {
      setSyncLoading(false)
    }
  }

  const dateRange = useMemo(() => {
    if (quick === 'yesterday') {
      const yesterday = kstDate(new Date(Date.now() - 86400000))
      return { start: yesterday, end: yesterday }
    }
    if (quick === 'month') {
      const today = kstDate()
      const [y, m] = today.split('-').map(Number)
      const yesterdayDate = new Date(`${today}T12:00:00`)
      yesterdayDate.setDate(yesterdayDate.getDate() - 1)
      const yesterday = kstDate(yesterdayDate)
      return { start: `${y}-${String(m).padStart(2, '0')}-01`, end: yesterday }
    }
    if (year || month || week || day) {
      const y = year || 0
      if (month) {
        const last = y ? new Date(y, month, 0).getDate() : 31
        const start = y ? `${y}-${String(month).padStart(2, '0')}-01` : '1900-01-01'
        const end = y ? `${y}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}` : '2999-12-31'
        return { start, end }
      }
      if (y) return { start: `${y}-01-01`, end: `${y}-12-31` }
    }
    return { start: '1900-01-01', end: '2999-12-31' }
  }, [quick, year, month, week, day])

  const filteredRows = useMemo(() => transactions.filter(row => {
    if (business !== 'all' && row.business !== business) return false
    if (manager !== 'all' && row.manager !== manager) return false
    if (row.date < dateRange.start || row.date > dateRange.end) return false
    if (week && row.week !== week) return false
    if (day && row.day !== day) return false
    return true
  }), [transactions, business, manager, dateRange, week, day])

  function rateFor(row: RewardRow) {
    const applicable = rates
      .filter(r => r.business === row.business && r.manager === row.manager && r.effective_from <= row.date)
      .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0]
    return applicable ? Number(applicable.rate) : 40
  }

  const calculations = useMemo(() => filteredRows.map(row => {
    const isTest = row.category === '테스트'
    const sales = isTest ? 0 : row.sales
    const purchase = isTest ? 0 : row.purchase
    const operatingProfit = sales - purchase
    const incentiveRate = rateFor(row)
    const incentive = operatingProfit * (incentiveRate / 100) * -1
    const companyProfit = sales + incentive
    return { ...row, isTest, sales, purchase, operatingProfit, incentiveRate, incentive, companyProfit }
  }), [filteredRows, rates])

  const periodExpenses = useMemo(() => expenses.filter(e =>
    e.expense_date >= dateRange.start &&
    e.expense_date <= dateRange.end &&
    (business === 'all' || e.payer_business === 'shared' || e.payer_business === business)
  ).reduce((sum, e) => sum + Number(e.amount), 0), [expenses, dateRange, business])

  const cumulativeProfit = useMemo(() => transactions.reduce((sum, row) => {
    const isTest = row.category === '테스트'
    const sales = isTest ? 0 : row.sales
    const purchase = isTest ? 0 : row.purchase
    const operatingProfit = sales - purchase
    const incentiveRate = rateFor(row)
    return sum + sales - operatingProfit * (incentiveRate / 100)
  }, 0), [transactions, rates])
  const cumulativeExpenses = useMemo(() => expenses.reduce((sum, e) => sum + Number(e.amount), 0), [expenses])
  const recoveryRate = cumulativeExpenses ? (cumulativeProfit / cumulativeExpenses) * 100 : 0

  const totalSales = calculations.reduce((s, r) => s + r.sales, 0)
  const totalPurchase = calculations.reduce((s, r) => s + r.purchase, 0)
  const operatingProfit = totalSales - totalPurchase
  const totalIncentive = calculations.reduce((s, r) => s + r.incentive, 0)
  const companyProfit = calculations.reduce((s, r) => s + r.companyProfit, 0)
  const finalProfit = companyProfit - periodExpenses

  const managers = Array.from(new Set(translations(transactions).map(r => r.manager).filter(Boolean))).sort()
  function translations(rows: RewardRow[]) { return rows }
  const years = Array.from(new Set(transactions.map(r => r.year))).sort((a, b) => b - a)

  const businessSummary = useMemo(() => ['illryu', 'j2lab'].map(b => {
    const rows = calculations.filter(r => r.business === b)
    return {
      business: b,
      test: rows.filter(r => r.category === '테스트').reduce((s, r) => s + r.slots, 0),
      managed: rows.filter(r => r.category === '관리').reduce((s, r) => s + r.slots, 0),
      guarantee: rows.filter(r => r.category === '보장').reduce((s, r) => s + r.slots, 0),
      receiving: rows.filter(r => r.category === '접수').reduce((s, r) => s + r.slots, 0),
      slots: rows.reduce((s, r) => s + r.slots, 0),
      sales: rows.reduce((s, r) => s + r.sales, 0),
      purchase: rows.reduce((s, r) => s + r.purchase, 0),
      operating: rows.reduce((s, r) => s + r.operatingProfit, 0),
      incentive: rows.reduce((s, r) => s + r.incentive, 0),
      company: rows.reduce((s, r) => s + r.companyProfit, 0),
    }
  }), [calculations])

  const totalSummary = useMemo(() => businessSummary.reduce((t, r) => ({
    test: t.test + r.test, managed: t.managed + r.managed, guarantee: t.guarantee + r.guarantee,
    receiving: t.receiving + r.receiving, slots: t.slots + r.slots, sales: t.sales + r.sales,
    purchase: t.purchase + r.purchase, operating: t.operating + r.operating,
    incentive: t.incentive + r.incentive, company: t.company + r.company,
  }), { test: 0, managed: 0, guarantee: 0, receiving: 0, slots: 0, sales: 0, purchase: 0, operating: 0, incentive: 0, company: 0 }), [businessSummary])

  const managerSummary = useMemo(() => {
    const map = new Map<string, any>()
    calculations.forEach(r => {
      const key = `${r.business}|${r.manager || '(미지정)'}`
      const row = map.get(key) || { business: r.business, manager: r.manager || '(미지정)', test: 0, managed: 0, guarantee: 0, receiving: 0, sales: 0, purchase: 0, operating: 0, incentiveRate: r.incentiveRate, incentive: 0, company: 0 }
      row.test += r.category === '테스트' ? r.slots : 0
      row.managed += r.category === '관리' ? r.slots : 0
      row.guarantee += r.category === '보장' ? r.slots : 0
      row.receiving += r.category === '접수' ? r.slots : 0
      row.sales += r.sales
      row.purchase += r.purchase
      row.operating += r.operatingProfit
      row.incentive += r.incentive
      row.company += r.companyProfit
      map.set(key, row)
    })
    return Array.from(map.values())
  }, [calculations])

  const dailyChart = useMemo(() => {
    const map = new Map<string, { date: string; sales: number; company: number }>()
    calculations.forEach(r => {
      const row = map.get(r.date) || { date: r.date, sales: 0, company: 0 }
      row.sales += r.sales
      row.company += r.companyProfit
      map.set(r.date, row)
    })
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date))
  }, [calculations])
  const businessChart = useMemo(() => businessSummary.map(r => ({ name: businessLabel(r.business), company: r.company })), [businessSummary])
  const slotsChart = useMemo(() => businessSummary.map(r => ({ name: businessLabel(r.business), slots: r.slots, test: r.test, managed: r.managed, guarantee: r.guarantee, receiving: r.receiving })), [businessSummary])
  const categoryChart = useMemo(() => [
    { name: '접수', value: calculations.filter(r => r.category === '접수').reduce((s, r) => s + r.slots, 0) },
    { name: '보장', value: calculations.filter(r => r.category === '보장').reduce((s, r) => s + r.slots, 0) },
    { name: '관리', value: calculations.filter(r => r.category === '관리').reduce((s, r) => s + r.slots, 0) },
    { name: '테스트', value: calculations.filter(r => r.category === '테스트').reduce((s, r) => s + r.slots, 0) },
  ], [calculations])

  async function saveExpense() {
    if (!expenseForm.item.trim()) return alert('지출 항목을 입력해주세요.')
    const { error } = expenseEditing
      ? await supabase.from('reward_expenses').update(expenseForm).eq('id', expenseEditing.id)
      : await supabase.from('reward_expenses').insert(expenseForm)
    if (error) return alert(error.message)
    const token = await getToken()
    await loadData(token)
    setExpenseOpen(false)
    setExpenseEditing(null)
  }
  async function deleteExpense(id: string) {
    if (!confirm('지출 내역을 삭제하시겠습니까?')) return
    const { error } = await supabase.from('reward_expenses').delete().eq('id', id)
    if (error) return alert(error.message)
    setExpenses(prev => prev.filter(e => e.id !== id))
  }
  function editExpense(row: Expense) {
    setExpenseEditing(row)
    setExpenseForm({ expense_date: row.expense_date, payer_business: row.payer_business, usage_type: row.usage_type, item: row.item, amount: row.amount, note: row.note })
    setExpenseOpen(true)
  }
  async function saveRate() {
    if (!rateForm.manager.trim()) return alert('담당자명을 입력해주세요.')
    if (rateForm.rate < 0 || rateForm.rate > 100) return alert('인센티브율은 0~100 사이로 입력해주세요.')
    const { error } = await supabase.from('reward_incentive_rates').upsert({
      business: rateForm.business,
      manager: rateForm.manager.trim(),
      rate: rateForm.rate,
      effective_from: rateForm.effective_from,
    }, { onConflict: 'business,manager,effective_from' })
    if (error) return alert(error.message)
    const token = await getToken()
    await loadData(token)
  }
  function editRate(row: Rate) {
    setRateForm({
      business: row.business,
      manager: row.manager,
      rate: Number(row.rate),
      effective_from: row.effective_from,
    })
    document.getElementById('incentive-management')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  async function saveReport(reportType: 'yesterday' | 'month' | 'comparison' | 'custom') {
    const { error } = await supabase.from('reward_reports').insert({
      report_date: kstDate(),
      report_type: reportType,
      filters: { quick, business, manager, year, month, week, day, dateRange },
      summary: { totalSales, totalIncentive, companyProfit, periodExpenses, finalProfit, recoveryRate },
    })
    if (error) return alert(error.message)
    alert('✅ 리워드 보고서가 저장되었습니다.')
  }
  async function downloadPdf() {
    const el = document.getElementById('reward-dashboard')
    if (!el) return
    const { default: html2canvas } = await import('html2canvas')
    const { default: jsPDF } = await import('jspdf')
    const canvas = await html2canvas(el, { scale: 1.5, useCORS: true })
    const pdf = new jsPDF('landscape', 'mm', 'a4')
    const w = pdf.internal.pageSize.getWidth()
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, (canvas.height * w) / canvas.width)
    pdf.save(`리워드손익보고서_${kstDate()}.pdf`)
  }
  async function downloadImage() {
    const el = document.getElementById('reward-dashboard')
    if (!el) return
    const { default: html2canvas } = await import('html2canvas')
    const canvas = await html2canvas(el, { scale: 2, useCORS: true })
    const link = document.createElement('a')
    link.download = `리워드손익보고서_${kstDate()}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
  }
  async function logout() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  if (loading) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>데이터 불러오는 중...</div>

  const CSS = `
    :root{--bg:#f5f7fa;--surface:#fff;--border:#e5e7eb;--text:#111827;--muted:#6b7280;--primary:#7c3aed;--hover:#f9fafb;--success:#16a34a;--danger:#dc2626}
    .dark{--bg:#0f0d1a;--surface:#1a1727;--border:#2d2640;--text:#f0eeff;--muted:#9ca3af;--hover:#252035}
    *{box-sizing:border-box} body{margin:0;background:var(--bg);color:var(--text);font-family:Pretendard,'Apple SD Gothic Neo',sans-serif}
    .wrap{min-height:100vh}.header{height:64px;padding:0 24px;display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:100;background:var(--surface);border-bottom:1px solid var(--border)}
    .logo{cursor:pointer}.logo b{display:block}.logo span{font-size:12px;color:var(--muted)}.header-right{display:flex;align-items:center;gap:6px}.nav{display:flex;gap:4px;margin-right:8px}.nav a{padding:7px 12px;border:1px solid var(--border);border-radius:6px;color:var(--muted);text-decoration:none;font-size:13px;font-weight:700}.nav a.active{background:var(--primary);color:#fff;border-color:var(--primary)}
    button,select,input{font-family:inherit}.btn{height:36px;padding:0 14px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-weight:700;cursor:pointer}.btn-primary{background:var(--primary);border-color:var(--primary);color:#fff}.btn-danger{color:var(--danger)}.btn:disabled{opacity:.5}
    .main{max-width:1500px;margin:auto;padding:24px;display:flex;flex-direction:column;gap:16px}.filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px}.filter{display:flex;flex-direction:column;gap:5px}.filter label{font-size:12px;color:var(--muted)}.filter select,.filter input{height:36px;border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text);padding:0 9px}.quick{display:flex;gap:4px}.quick button{height:36px;border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:6px;padding:0 10px;cursor:pointer}.quick button.active{background:var(--primary);color:#fff;border-color:var(--primary)}
    .kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:12px}.kpi{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px}.kpi label{display:block;font-size:12px;color:var(--muted);margin-bottom:8px}.kpi b{font-size:21px}.kpi b.neg{color:var(--danger)}.kpi b.pos{color:var(--success)}
    .card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px}.card h3{margin:0 0 12px;font-size:15px}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:12px}th{text-align:left;padding:9px 8px;border-bottom:2px solid var(--border);color:var(--muted);white-space:nowrap}td{padding:9px 8px;border-bottom:1px solid var(--border);white-space:nowrap}.amount{text-align:right;font-variant-numeric:tabular-nums}.total td{font-weight:800;background:var(--hover);border-top:2px solid var(--border)}
    .charts{display:grid;grid-template-columns:1.35fr 1fr;gap:16px}.chart-box{height:300px}.two-col{display:grid;grid-template-columns:1fr 1fr;gap:16px}.expense-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.form-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.form-grid input,.form-grid select{height:36px;border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text);padding:0 9px;width:100%}.sync-line{display:flex;gap:8px;align-items:center;color:var(--muted);font-size:12px}.theme{border:0;background:none;font-size:18px;cursor:pointer}.user{font-size:12px;color:var(--muted)}
    .management-links{display:flex;gap:8px;flex-wrap:wrap;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px 16px}.management-links button{height:38px;padding:0 14px;border-radius:7px;border:1px solid var(--border);background:var(--hover);color:var(--text);font-weight:800;cursor:pointer}.management-links button.primary{background:var(--primary);border-color:var(--primary);color:#fff}
    @media(max-width:1100px){.kpis{grid-template-columns:repeat(3,1fr)}.charts,.two-col,.expense-grid{grid-template-columns:1fr}.header{height:auto;padding:12px 16px}.header-right{flex-wrap:wrap}.nav{order:3;width:100%}}
  `

  return (
    <div className={dark ? 'dark' : ''}>
      <style>{CSS}</style>
      <div className="wrap" id="reward-dashboard">
        <header className="header">
          <div className="logo" onClick={() => router.push('/dashboard')}>
            <b>일류기획</b><span>리워드 손익 대시보드</span>
          </div>
          <div className="header-right">
            <nav className="nav">
              <a href="/dashboard">손익 대시보드</a><a href="/settlement">정산</a><a href="/daily-report">일마감</a><a className="active" href="/reward">리워드 손익</a>
            </nav>
            <button className="theme" onClick={() => setDark(v => !v)}>{dark ? '☀️' : '🌙'}</button>
            <span className="user">{userEmail}</span>
            <button className="btn" onClick={() => void logout()}>로그아웃</button>
            <button className="btn" onClick={() => void downloadImage()}>🖼 이미지</button>
            <button className="btn" onClick={() => void downloadPdf()}>PDF</button>
          </div>
        </header>

        <main className="main">
          {loadError && (
            <section className="card" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
              <b>연동 준비 필요</b>
              <div style={{ marginTop: 6, fontSize: 13 }}>{loadError}</div>
            </section>
          )}
          <section className="management-links" aria-label="리워드 관리 바로가기">
            <button className="primary" onClick={() => {
              setExpenseEditing(null)
              setExpenseForm({ expense_date: kstDate(), payer_business: 'shared', usage_type: '공동', item: '', amount: 0, note: '' })
              setExpenseOpen(true)
              document.getElementById('expense-management')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }}>+ 실제 지출 등록</button>
            <button onClick={() => document.getElementById('expense-management')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>실제 지출 내역·수정·삭제</button>
            <button className="primary" onClick={() => document.getElementById('incentive-management')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>담당자 인센티브율 설정</button>
          </section>
          <section className="filters">
            <div className="quick">
              <button className={quick === 'yesterday' ? 'active' : ''} onClick={() => setQuick('yesterday')}>전일</button>
              <button className={quick === 'month' ? 'active' : ''} onClick={() => setQuick('month')}>당월 누적</button>
              <button className={quick === 'all' ? 'active' : ''} onClick={() => setQuick('all')}>전체 누적</button>
            </div>
            <div className="filter"><label>사업자</label><select value={business} onChange={e => setBusiness(e.target.value as any)}><option value="all">전체</option><option value="illryu">일류기획</option><option value="j2lab">제이투랩</option></select></div>
            <div className="filter"><label>담당자</label><select value={manager} onChange={e => setManager(e.target.value)}><option value="all">전체</option>{managers.map(m => <option key={m} value={m}>{m}</option>)}</select></div>
            <div className="filter"><label>년도</label><select value={year} onChange={e => { setYear(+e.target.value); setQuick('all') }}><option value={0}>전체</option>{years.map(y => <option key={y} value={y}>{y}년</option>)}</select></div>
            <div className="filter"><label>월</label><select value={month} onChange={e => { setMonth(+e.target.value); setQuick('all') }}><option value={0}>전체</option>{Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>{m}월</option>)}</select></div>
            <div className="filter"><label>주차</label><select value={week} onChange={e => setWeek(e.target.value)}><option value="">전체</option>{['1주차','2주차','3주차','4주차','5주차'].map(w => <option key={w}>{w}</option>)}</select></div>
            <div className="filter"><label>일자</label><select value={day} onChange={e => setDay(+e.target.value)}><option value={0}>전체</option>{Array.from({ length: 31 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}일</option>)}</select></div>
            <div className="sync-line">
              <button className="btn btn-primary" disabled={syncLoading} onClick={() => void syncBusiness('illryu')}>{syncLoading ? '동기화 중...' : '일류기획 동기화'}</button>
              <button className="btn btn-primary" disabled={syncLoading} onClick={() => void syncBusiness('j2lab')}>{syncLoading ? '동기화 중...' : '제이투랩 동기화'}</button>
            </div>
          </section>

          <section className="kpis">
            {[
              ['총 발생 매출', fmtWon(totalSales), ''],
              ['인센티브 반영액', fmtWon(totalIncentive), totalIncentive < 0 ? 'neg' : 'pos'],
              ['회사 귀속 이익', fmtWon(companyProfit), companyProfit >= 0 ? 'pos' : 'neg'],
              ['실제 지출 비용', fmtWon(periodExpenses), 'neg'],
              ['최종 수지', fmtWon(finalProfit), finalProfit >= 0 ? 'pos' : 'neg'],
              ['투자비 회수율', `${recoveryRate.toFixed(1)}%`, recoveryRate < 0 ? 'neg' : recoveryRate > 0 ? 'pos' : ''],
            ].map(([label, value, cls]) => <div className="kpi" key={String(label)}><label>{label}</label><b className={String(cls)}>{value}</b></div>)}
          </section>

          <section className="card">
            <h3>사업자별 상세 현황</h3>
            <div className="table-wrap"><table>
              <thead><tr><th>사업자</th><th className="amount">테스트 슬롯</th><th className="amount">관리형 슬롯</th><th className="amount">보장형 슬롯</th><th className="amount">접수형 슬롯</th><th className="amount">총 사용 슬롯</th><th className="amount">실제 발생 매출</th><th className="amount">매입 차감액</th><th className="amount">영업이익</th><th className="amount">인센티브</th><th className="amount">회사 귀속 이익</th></tr></thead>
              <tbody>
                {businessSummary.map(r => <tr key={r.business}><td>{businessLabel(r.business)}</td><td className="amount">{fmt(r.test)}</td><td className="amount">{fmt(r.managed)}</td><td className="amount">{fmt(r.guarantee)}</td><td className="amount">{fmt(r.receiving)}</td><td className="amount">{fmt(r.slots)}</td><td className="amount">{fmt(r.sales)}</td><td className="amount">{fmt(r.purchase)}</td><td className="amount">{fmt(r.operating)}</td><td className="amount">{fmt(r.incentive)}</td><td className="amount">{fmt(r.company)}</td></tr>)}
                <tr className="total"><td>합계</td><td className="amount">{fmt(totalSummary.test)}</td><td className="amount">{fmt(totalSummary.managed)}</td><td className="amount">{fmt(totalSummary.guarantee)}</td><td className="amount">{fmt(totalSummary.receiving)}</td><td className="amount">{fmt(totalSummary.slots)}</td><td className="amount">{fmt(totalSummary.sales)}</td><td className="amount">{fmt(totalSummary.purchase)}</td><td className="amount">{fmt(totalSummary.operating)}</td><td className="amount">{fmt(totalSummary.incentive)}</td><td className="amount">{fmt(totalSummary.company)}</td></tr>
              </tbody>
            </table></div>
          </section>

          <section className="card">
            <h3>담당자별 상세 현황</h3>
            <div className="table-wrap"><table><thead><tr><th>사업자</th><th>담당자</th><th className="amount">접수</th><th className="amount">보장</th><th className="amount">관리</th><th className="amount">테스트</th><th className="amount">매출</th><th className="amount">매입 차감</th><th className="amount">영업이익</th><th className="amount">인센티브율</th><th className="amount">인센티브</th><th className="amount">회사 귀속 이익</th></tr></thead>
              <tbody>{managerSummary.map(r => <tr key={`${r.business}-${r.manager}`}><td>{businessLabel(r.business)}</td><td>{r.manager}</td><td className="amount">{fmt(r.receiving)}</td><td className="amount">{fmt(r.guarantee)}</td><td className="amount">{fmt(r.managed)}</td><td className="amount">{fmt(r.test)}</td><td className="amount">{fmt(r.sales)}</td><td className="amount">{fmt(r.purchase)}</td><td className="amount">{fmt(r.operating)}</td><td className="amount">{r.incentiveRate}%</td><td className="amount">{fmt(r.incentive)}</td><td className="amount">{fmt(r.company)}</td></tr>)}</tbody>
            </table></div>
          </section>

          <section className="charts">
            <div className="card"><h3>일자별 매출 및 회사 이익 추이</h3><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={dailyChart}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="date"/><YAxis/><Tooltip/><Legend/><Line type="monotone" dataKey="sales" name="매출" stroke="#7c3aed"/><Line type="monotone" dataKey="company" name="회사 이익" stroke="#10b981"/></LineChart></ResponsiveContainer></div></div>
            <div className="card"><h3>사업자별 회사 이익 비교</h3><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><BarChart data={businessChart}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/><YAxis/><Tooltip/><Bar dataKey="company" name="회사 이익" fill="#7c3aed"/></BarChart></ResponsiveContainer></div></div>
          </section>
          <section className="charts">
            <div className="card"><h3>사업자별 슬롯 사용 현황</h3><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><BarChart data={slotsChart}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/><YAxis/><Tooltip/><Legend/><Bar dataKey="receiving" name="접수" stackId="a" fill="#7c3aed"/><Bar dataKey="guarantee" name="보장" stackId="a" fill="#0ea5e9"/><Bar dataKey="managed" name="관리" stackId="a" fill="#f59e0b"/><Bar dataKey="test" name="테스트" stackId="a" fill="#10b981"/></BarChart></ResponsiveContainer></div></div>
            <div className="card"><h3>유형별 슬롯 사용 비중</h3><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categoryChart} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>{categoryChart.map((_, i) => <Cell key={i} fill={colors[i]}/>)}</Pie><Tooltip/><Legend/></PieChart></ResponsiveContainer></div></div>
          </section>

          <section className="expense-grid">
            <div className="card" id="expense-management">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0 }}>실제 지출 관리</h3>
                <button className="btn btn-primary" onClick={() => { setExpenseEditing(null); setExpenseForm({ expense_date: kstDate(), payer_business: 'shared', usage_type: '공동', item: '', amount: 0, note: '' }); setExpenseOpen(v => !v) }}>+ 지출 등록</button>
              </div>
              {expenseOpen && <div className="form-grid" style={{ marginBottom: 12 }}>
                <input type="date" value={expenseForm.expense_date} onChange={e => setExpenseForm(v => ({ ...v, expense_date: e.target.value }))}/>
                <select value={expenseForm.payer_business} onChange={e => setExpenseForm(v => ({ ...v, payer_business: e.target.value as Expense['payer_business'] }))}><option value="shared">공동</option><option value="illryu">일류기획</option><option value="j2lab">제이투랩</option></select>
                <select value={expenseForm.usage_type} onChange={e => setExpenseForm(v => ({ ...v, usage_type: e.target.value as Expense['usage_type'] }))}><option>공동</option><option>사업자별</option></select>
                <input placeholder="지출 항목" value={expenseForm.item} onChange={e => setExpenseForm(v => ({ ...v, item: e.target.value }))}/>
                <input type="number" placeholder="금액" value={expenseForm.amount} onChange={e => setExpenseForm(v => ({ ...v, amount: +e.target.value }))}/>
                <input placeholder="비고" value={expenseForm.note} onChange={e => setExpenseForm(v => ({ ...v, note: e.target.value }))}/>
                <button className="btn btn-primary" onClick={() => void saveExpense()}>{expenseEditing ? '수정' : '등록'}</button>
              </div>}
              <div className="table-wrap"><table><thead><tr><th>일자</th><th>결제 사업자</th><th>구분</th><th>항목</th><th className="amount">금액</th><th>비고</th><th></th></tr></thead><tbody>{expenses.map(e => <tr key={e.id}><td>{e.expense_date}</td><td>{e.payer_business === 'shared' ? '공동' : businessLabel(e.payer_business)}</td><td>{e.usage_type}</td><td>{e.item}</td><td className="amount">{fmt(e.amount)}</td><td>{e.note}</td><td><button className="btn" onClick={() => editExpense(e)}>수정</button> <button className="btn btn-danger" onClick={() => void deleteExpense(e.id)}>삭제</button></td></tr>)}</tbody></table></div>
            </div>
            <div className="card" id="incentive-management">
              <h3>담당자별 인센티브율 설정</h3>
              <div className="form-grid">
                <select value={rateForm.business} onChange={e => setRateForm(v => ({ ...v, business: e.target.value as Rate['business'] }))}><option value="illryu">일류기획</option><option value="j2lab">제이투랩</option></select>
                <input placeholder="담당자명" value={rateForm.manager} onChange={e => setRateForm(v => ({ ...v, manager: e.target.value }))}/>
                <input type="number" min={0} max={100} value={rateForm.rate} onChange={e => setRateForm(v => ({ ...v, rate: +e.target.value }))}/>
                <input type="date" value={rateForm.effective_from} onChange={e => setRateForm(v => ({ ...v, effective_from: e.target.value }))}/>
                <button className="btn btn-primary" onClick={() => void saveRate()}>율 저장</button>
              </div>
              <div className="table-wrap" style={{ marginTop: 12 }}><table><thead><tr><th>사업자</th><th>담당자</th><th className="amount">인센티브율</th><th>적용 시작일</th><th></th></tr></thead><tbody>{rates.map(r => <tr key={r.id}><td>{businessLabel(r.business)}</td><td>{r.manager}</td><td className="amount">{r.rate}%</td><td>{r.effective_from}</td><td><button className="btn" onClick={() => editRate(r)}>수정</button></td></tr>)}</tbody></table></div>
            </div>
          </section>

          <section className="card">
            <h3>보고 및 저장</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn" onClick={() => void saveReport('yesterday')}>전일 실적 저장</button>
              <button className="btn" onClick={() => void saveReport('month')}>당월 누적 실적 저장</button>
              <button className="btn" onClick={() => void saveReport('comparison')}>전일·당월 비교 저장</button>
              <button className="btn" onClick={() => void saveReport('custom')}>현재 조회 저장</button>
              <button className="btn btn-primary" onClick={() => void downloadPdf()}>PDF 다운로드</button>
              <button className="btn btn-primary" onClick={() => void downloadImage()}>보고용 이미지 저장</button>
            </div>
            <p style={{ color: 'var(--muted)', fontSize: 12, marginTop: 12 }}>
              조회 기간: {dateRange.start} ~ {dateRange.end}
              {' · '}일류기획 동기화: {syncStatus.illryu?.synced_at ? new Date(syncStatus.illryu.synced_at).toLocaleString('ko-KR') : '미실행'}
              {' · '}제이투랩 동기화: {syncStatus.j2lab?.synced_at ? new Date(syncStatus.j2lab.synced_at).toLocaleString('ko-KR') : '미실행'}
            </p>
          </section>
        </main>
      </div>
    </div>
  )
}
