/**
 * LUMEN AddFund — Mobile-first topup page + Add Fund History Ledger Tab
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLang } from '../context/LangContext';
import { supabase } from '../lib/supabase';
import { Coins, ChevronRight, Loader2, Info, ShieldAlert, ReceiptText } from 'lucide-react';
import FundHistoryLedger, {
  normalizeTopupStatus,
  type TopupWithUser,
  type TransactionWithUser,
} from '../components/FundHistoryLedger';

export default function AddFund() {
  const { user, balance, refreshBalance } = useAuth();
  const { showSuccess, showError } = useToast();
  const { lang } = useLang();
  const isBn = lang === 'bn';

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'history' ? 'history' : 'add';
  const [activeTab, setActiveTab] = useState<'add' | 'history'>(initialTab);

  const [amount, setAmount] = useState<number | ''>('');
  const [loading, setLoading] = useState(false);

  const [topupSessions, setTopupSessions] = useState<TopupWithUser[]>([]);
  const [transactions, setTransactions] = useState<TransactionWithUser[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const presets = [50, 100, 200, 300, 500, 1000];

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'history') setActiveTab('history');
    else if (t === 'add') setActiveTab('add');
  }, [searchParams]);

  const loadHistory = useCallback(async () => {
    if (!user) return;
    setHistoryLoading(true);
    try {
      const [sessRes, txnRes] = await Promise.all([
        supabase
          .from('topup_sessions')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('transactions')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
      ]);
      setTopupSessions((sessRes.data as TopupWithUser[]) || []);
      setTransactions((txnRes.data as TransactionWithUser[]) || []);
    } catch {
      // keep silent non-blocking on background preload
    } finally {
      setHistoryLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const switchTab = (tab: 'add' | 'history') => {
    setActiveTab(tab);
    setSearchParams(tab === 'history' ? { tab: 'history' } : {}, { replace: true });
    if (tab === 'history') loadHistory();
  };

  const handleProceedPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || amount < 10) {
      showError(isBn ? 'সর্বনিম্ন রিচার্জ ৳১০!' : 'Minimum recharge amount is ৳10!');
      return;
    }
    setLoading(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Session expired. Please log in again.');
      const response = await fetch(
        'https://wwtsltimoaqgmbvsfbfv.supabase.co/functions/v1/create-topup-session',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ amount: Number(amount) }),
        }
      );
      if (!response.ok) {
        const e2 = await response.json().catch(() => ({}));
        throw new Error(e2.message || e2.error || `Server error (${response.status})`);
      }
      const data = await response.json();
      if (data?.checkout_url) {
        showSuccess('Redirecting to payment...');
        window.location.href = data.checkout_url;
      } else throw new Error('Checkout URL not received!');
    } catch (err: any) {
      showError(err.message || 'Payment session failed!');
    } finally {
      setLoading(false);
    }
  };

  const declinedCount = topupSessions.filter((s) => normalizeTopupStatus(s.status) === 'declined').length;

  return (
    <div className="page-enter page-wrap">
      <div
        style={{
          maxWidth: activeTab === 'history' ? 920 : 480,
          margin: '0 auto',
          padding: '1.25rem 1rem 3rem',
          transition: 'max-width 0.2s ease',
        }}
      >
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '1.15rem' }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 16,
              background: 'var(--accent-s)',
              border: '1px solid var(--accent-g)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 32px var(--accent-s)',
              marginBottom: '0.75rem',
            }}
          >
            {activeTab === 'history' ? (
              <ReceiptText size={24} color="var(--accent)" strokeWidth={1.6} />
            ) : (
              <Coins size={24} color="var(--accent)" strokeWidth={1.6} />
            )}
          </div>
          <h1
            style={{
              fontFamily: 'var(--font-serif)',
              fontStyle: 'italic',
              fontSize: '1.5rem',
              fontWeight: 700,
              color: 'var(--text)',
              margin: 0,
              letterSpacing: '-0.02em',
            }}
          >
            {activeTab === 'history'
              ? isBn
                ? 'লেনদেনের হিসাব'
                : 'Fund History & Ledger'
              : isBn
                ? 'ফান্ড যোগ করুন'
                : 'Add Funds'}
          </h1>
          <p style={{ color: 'var(--text-mute)', fontSize: '0.78rem', margin: '0.3rem 0 0' }}>
            {activeTab === 'history'
              ? isBn
                ? 'সফল, ডিক্লাইন ও ওয়ালেট লেনদেনের পূর্ণ বিবরণ'
                : 'Track successful deposits, declined attempts & wallet balance history'
              : 'bKash · Nagad · Rocket'}
          </p>
        </div>

        {/* 2-Tab Switcher: Add Fund vs Fund History (লেনদেন) */}
        <div
          className="grid grid-cols-2 p-1 rounded-2xl mb-4"
          style={{
            background: 'var(--bg-1)',
            border: '1px solid var(--line-2)',
            maxWidth: 440,
            marginLeft: 'auto',
            marginRight: 'auto',
          }}
        >
          <button
            type="button"
            onClick={() => switchTab('add')}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
            style={{
              background: activeTab === 'add' ? 'var(--accent-s)' : 'transparent',
              color: activeTab === 'add' ? 'var(--accent)' : 'var(--text-mute)',
              border: activeTab === 'add' ? '1px solid var(--accent-g)' : '1px solid transparent',
            }}
          >
            <Coins size={14} />
            <span>{isBn ? 'ফান্ড যোগ করুন' : 'Add Funds'}</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('history')}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
            style={{
              background: activeTab === 'history' ? 'var(--accent-s)' : 'transparent',
              color: activeTab === 'history' ? 'var(--accent)' : 'var(--text-mute)',
              border: activeTab === 'history' ? '1px solid var(--accent-g)' : '1px solid transparent',
            }}
          >
            <ReceiptText size={14} />
            <span>{isBn ? 'লেনদেনের হিসাব' : 'Fund History'}</span>
            {topupSessions.length > 0 && (
              <span
                className="font-mono text-[10px] px-1.5 rounded-full"
                style={{
                  background: declinedCount > 0 ? 'rgba(239,68,68,0.14)' : 'var(--glass)',
                  color: declinedCount > 0 ? '#ef4444' : 'var(--text-mute)',
                }}
              >
                {topupSessions.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'add' ? (
          <>
            {/* Balance */}
            <div
              style={{
                background: 'linear-gradient(135deg,var(--accent-s) 0%,var(--accent-s) 100%)',
                border: '1px solid var(--accent-s)',
                borderRadius: 18,
                padding: '1.125rem',
                textAlign: 'center',
                marginBottom: '1rem',
              }}
            >
              <div
                style={{
                  fontSize: '0.6rem',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: 'var(--text-mute)',
                  marginBottom: '0.35rem',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {isBn ? 'বর্তমান ব্যালেন্স' : 'Current Balance'}
              </div>
              <div className="balance-glow">৳{(balance || 0).toLocaleString()}</div>
            </div>

            <form onSubmit={handleProceedPayment}>
              <div className="glass-card--static" style={{ padding: '1.125rem' }}>
                {/* Presets — 3 per row */}
                <div
                  style={{
                    fontSize: '0.6rem',
                    fontWeight: 700,
                    letterSpacing: '0.1em',
                    textTransform: 'uppercase',
                    color: 'var(--text-mute)',
                    marginBottom: '0.6rem',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {isBn ? 'দ্রুত নির্বাচন' : 'Quick Select'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '0.5rem', marginBottom: '1rem' }}>
                  {presets.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setAmount(p)}
                      className={`preset-btn ${amount === p ? 'active' : ''}`}
                    >
                      ৳{p}
                    </button>
                  ))}
                </div>

                {/* Custom amount */}
                <div
                  style={{
                    fontSize: '0.6rem',
                    fontWeight: 700,
                    letterSpacing: '0.1em',
                    textTransform: 'uppercase',
                    color: 'var(--text-mute)',
                    marginBottom: '0.5rem',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {isBn ? 'নিজের পরিমাণ লিখুন' : 'Custom Amount'}
                </div>
                <div style={{ position: 'relative', marginBottom: '1rem' }}>
                  <span
                    style={{
                      position: 'absolute',
                      left: '0.875rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      fontSize: '1rem',
                      fontWeight: 700,
                      color: 'var(--accent)',
                      fontFamily: 'var(--font-mono)',
                      pointerEvents: 'none',
                    }}
                  >
                    ৳
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={10}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder={isBn ? 'পরিমাণ দিন (সর্বনিম্ন ৳১০)' : 'Enter amount (min ৳10)'}
                    className="lumen-input-plain"
                    style={{ paddingLeft: '1.75rem' }}
                  />
                </div>

                {/* Info */}
                <div
                  style={{
                    display: 'flex',
                    gap: '0.5rem',
                    padding: '0.625rem 0.75rem',
                    background: 'rgba(99,102,241,0.06)',
                    border: '1px solid rgba(99,102,241,0.12)',
                    borderRadius: 12,
                    marginBottom: '1rem',
                  }}
                >
                  <Info size={13} style={{ color: '#818cf8', flexShrink: 0, marginTop: 1 }} />
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-mute)', lineHeight: 1.5 }}>
                    {isBn
                      ? 'পেমেন্টের পর ব্যালেন্স স্বয়ংক্রিয়ভাবে যুক্ত হবে। "লেনদেনের হিসাব" ট্যাবে সফল বা ডিক্লাইন হিস্ট্রি দেখতে পারবেন।'
                      : 'Balance updates automatically after payment. Check the Fund History tab to see successful or declined attempts.'}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={loading || !amount || Number(amount) < 10}
                  className="btn-accent"
                  style={{
                    width: '100%',
                    opacity: loading || !amount || Number(amount) < 10 ? 0.5 : 1,
                    fontSize: '0.875rem',
                    padding: '0.875rem',
                  }}
                >
                  {loading ? (
                    <>
                      <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} />{' '}
                      {isBn ? 'প্রসেসিং…' : 'Processing…'}
                    </>
                  ) : (
                    <>
                      {isBn ? 'পেমেন্টে এগিয়ে যান' : 'Proceed to Payment'} <ChevronRight size={15} />
                    </>
                  )}
                  <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
                </button>
              </div>
            </form>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.35rem',
                marginTop: '1rem',
                fontSize: '0.68rem',
                color: 'var(--text-faint)',
              }}
            >
              <ShieldAlert size={11} /> Secured payment · Panel Bazaar BD
            </div>
          </>
        ) : (
          <FundHistoryLedger
            isBn={isBn}
            topupSessions={topupSessions}
            transactions={transactions}
            loading={historyLoading}
            onRefresh={async () => {
              await Promise.all([refreshBalance(), loadHistory()]);
            }}
          />
        )}
      </div>
    </div>
  );
}
