import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function GET(request: NextRequest) {
  const authorization = request.headers.get('authorization')
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!accessToken) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 })
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    }
  )
  const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  const { data: userData, error: authError } = await auth.auth.getUser(accessToken)
  if (authError || !userData.user) return NextResponse.json({ error: '로그인 세션이 만료되었습니다.' }, { status: 401 })

  const [transactions, expenses, rates, sync] = await Promise.all([
    supabase.from('reward_transactions').select('*').order('date', { ascending: false }),
    supabase.from('reward_expenses').select('*').order('expense_date', { ascending: false }),
    supabase.from('reward_incentive_rates').select('*').order('effective_from', { ascending: false }),
    supabase.from('reward_sync_status').select('*'),
  ])
  if (transactions.error) {
    const missingTable = transactions.error.code === 'PGRST205'
    return NextResponse.json({
      error: missingTable
        ? '리워드 데이터베이스 테이블이 아직 생성되지 않았습니다. Supabase SQL 마이그레이션 005_reward.sql을 먼저 실행해주세요.'
        : transactions.error.message,
    }, { status: missingTable ? 503 : 500 })
  }
  return NextResponse.json({
    transactions: transactions.data || [],
    expenses: expenses.data || [],
    rates: rates.data || [],
    sync: sync.data || [],
  })
}
