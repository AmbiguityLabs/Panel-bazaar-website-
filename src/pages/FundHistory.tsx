import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ReceiptText, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LangContext';
import { useToast } from '../context/ToastContext';
import FundHistoryLedger, { type TopupWithUser, type TransactionWithUser } from '../components/FundHistoryLedger';

export default function FundHistory() {
  const { user, balance, refreshBalance } = useAuth();
  const { lang } = useLang();
  const { showError } = useToast();
  const isBn = lang === 'bn';

  const [topupSessions, setTopupSessions] = useState<TopupWithUser[]>([]);
  const [transactions, setTransactions] = useState<TransactionWithUser[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLedger = useCallback(async () => {
    if (!user) return;
    setLoading(true);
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

      if (sessRes.error) console.warn('topup_sessions fetch:', sessRes.error.message);
      if (txnRes.error) console.warn('transactions fetch:', txnRes.error.message);

      setTopupSessions((sessRes.data as TopupWithUser[]) || []);
      setTransactions((txnRes.data as TransactionWithUser[]) || []);
    } catch (err: any) {
      showError(err?.message || 'Failed to load fund history');
    } finally {
      setLoading(false);
    }
  }, [user, showError]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleRefresh = async () => {
    await Promise.all([refreshBalance(), loadLedger()]);
  };

  return (
    <div className="page-enter page-wrap">
      <div style={{ maxWidth: 960, margin: '0 auto', padding: '1.25rem 1rem 3rem' }}>
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: 14,
                background: 'var(--accent-s)',
                border: '1px solid var(--accent-g)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <ReceiptText size={21} color="var(--accent)" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: 'var(--text)' }}>
                {isBn ? 'লেনদেনের হিসাব (Add Fund History)' : 'Add Fund & Transaction History'}
              </h1>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.76rem', color: 'var(--text-mute)' }}>
                {isBn
                  ? 'কোথায়, কখন, কত টাকা — সফল, ডিক্লাইন ও ওয়ালেট ব্যালেন্সের সম্পূর্ণ হিসাব'
                  : 'Complete ledger of successful top-ups, declined attempts, pending payments & wallet spend'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="px-3 py-1.5 rounded-xl font-mono text-xs font-bold"
              style={{
                background: 'var(--accent-s)',
                border: '1px solid var(--accent-g)',
                color: 'var(--accent)',
              }}
            >
              {isBn ? 'ব্যালেন্স: ' : 'Bal: '}৳{(balance || 0).toLocaleString()}
            </div>
            <Link to="/add-fund" className="btn-accent text-xs py-2 px-3.5 no-underline">
              <Plus size={14} /> {isBn ? 'ফান্ড যোগ করুন' : 'Add Funds'}
            </Link>
          </div>
        </div>

        <FundHistoryLedger
          isBn={isBn}
          topupSessions={topupSessions}
          transactions={transactions}
          loading={loading}
          onRefresh={handleRefresh}
        />
      </div>
    </div>
  );
}
