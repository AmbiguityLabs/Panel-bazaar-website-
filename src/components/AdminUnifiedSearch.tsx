import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Folder,
  FolderOpen,
  FileKey2,
  FileText,
  ReceiptText,
  Inbox,
  Megaphone,
  Boxes,
  ChevronRight,
  ChevronDown,
  Copy,
  Check,
  Edit2,
  Plus,
  X,
  ArrowUpRight,
  CheckCircle,
  Layers,
} from 'lucide-react';
import type {
  Announcement,
  Category,
  CustomBundle,
  Package,
  Product,
  StockRequest,
  TopupSession,
} from '../types';

type SearchScope = 'all' | 'folders' | 'packages' | 'files' | 'activity' | 'notices';

export interface AdminUnifiedSearchProps {
  isBn: boolean;
  categories: Category[];
  products: Product[];
  packages: Package[];
  stockItems: any[];
  orders: any[];
  requests: (StockRequest & { users?: { email?: string } })[];
  announcements: Announcement[];
  bundles: CustomBundle[];
  topupSessions?: (TopupSession & { user_email?: string; users?: { email?: string } | null })[];
  stockCountByPkg: Record<string, number>;
  onNavigateTab: (tab: any, opts?: { search?: string; filter?: string }) => void;
  onEditProduct: (p: Product) => void;
  onAddPackage: (productId?: string) => void;
  onEditPackage: (pk: Package) => void;
  onTogglePackage: (id: string, cur: boolean) => void;
  onAddStock: (packageId?: string) => void;
  onCopyText: (id: string, value: string) => void;
  onDoneRequest: (id: string) => void;
  onEditAnnouncement: (a: Announcement) => void;
}

interface SearchEntry {
  id: string;
  kind: 'category' | 'product' | 'package' | 'stock' | 'bundle' | 'order' | 'request' | 'announcement' | 'topup';
  scope: Exclude<SearchScope, 'all'>;
  title: string;
  path: string;
  meta: string;
  badgeText?: string;
  badgeTone?: 'accent' | 'warn' | 'danger' | 'muted';
  searchText: string;
  scoreBoost: number;
  raw: any;
}

function highlightMatch(text: string, query: string) {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (!tokens.length || !text) return text;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, i) =>
    tokens.some((t) => part.toLowerCase() === t) ? (
      <mark
        key={i}
        style={{
          background: 'var(--accent-s)',
          color: 'var(--accent)',
          borderRadius: 3,
          padding: '0 2px',
          fontWeight: 700,
        }}
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

export default function AdminUnifiedSearch({
  isBn,
  categories,
  products,
  packages,
  stockItems,
  orders,
  requests,
  announcements,
  bundles,
  topupSessions = [],
  stockCountByPkg,
  onNavigateTab,
  onEditProduct,
  onAddPackage,
  onEditPackage,
  onTogglePackage,
  onAddStock,
  onCopyText,
  onDoneRequest,
  onEditAnnouncement,
}: AdminUnifiedSearchProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 20);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const packageMap = useMemo(() => {
    const map = new Map<string, Package>();
    packages.forEach((pk) => map.set(pk.id, pk));
    return map;
  }, [packages]);

  const allEntries = useMemo<SearchEntry[]>(() => {
    const entries: SearchEntry[] = [];

    for (const cat of categories) {
      const catProds = products.filter((p) => p.category === cat.name);
      entries.push({
        id: `cat:${cat.id}`,
        kind: 'category',
        scope: 'folders',
        title: cat.name,
        path: `Root / ${cat.name}`,
        meta: `${catProds.length} ${isBn ? 'টি প্রোডাক্ট' : 'products'} · /${cat.slug}`,
        badgeText: cat.is_active ? 'Folder' : 'Hidden',
        badgeTone: cat.is_active ? 'accent' : 'muted',
        searchText: `${cat.name} ${cat.slug} folder category ${cat.is_active ? 'active' : 'hidden'}`,
        scoreBoost: 5,
        raw: cat,
      });
    }

    for (const prod of products) {
      const prodPkgs = packages.filter((pk) => pk.product_id === prod.id);
      const prodStock = prodPkgs.reduce((sum, pk) => sum + (stockCountByPkg[pk.id] || 0), 0);
      entries.push({
        id: `prod:${prod.id}`,
        kind: 'product',
        scope: 'folders',
        title: prod.name,
        path: `${prod.category || 'Uncategorized'} / ${prod.name}`,
        meta: `${prodPkgs.length} pkgs · ${prodStock} in stock`,
        badgeText: prod.is_active ? (prodStock > 0 ? 'Active' : 'Out of Stock') : 'Hidden',
        badgeTone: !prod.is_active ? 'muted' : prodStock > 0 ? 'accent' : 'danger',
        searchText: `${prod.name} ${prod.description || ''} ${prod.category || ''} product folder ${
          prod.is_active ? 'active' : 'hidden'
        } ${prodStock === 0 ? 'out of stock empty' : 'in stock'}`,
        scoreBoost: 6,
        raw: prod,
      });
    }

    for (const pk of packages) {
      const prod = productMap.get(pk.product_id);
      const avail = stockCountByPkg[pk.id] || 0;
      const catName = prod?.category || 'Uncategorized';
      const prodName = prod?.name || 'Unknown Product';
      entries.push({
        id: `pkg:${pk.id}`,
        kind: 'package',
        scope: 'packages',
        title: `${prodName} — ${pk.days} Days`,
        path: `${catName} / ${prodName} / ${pk.days}d`,
        meta: `৳${Number(pk.price).toLocaleString()} · ${avail} available`,
        badgeText: pk.is_active ? (avail > 0 ? 'Active' : 'Empty') : 'Inactive',
        badgeTone: !pk.is_active ? 'muted' : avail > 0 ? 'accent' : 'warn',
        searchText: `${prodName} ${catName} ${pk.days}d ${pk.days} days ৳${pk.price} ${pk.price} package ${
          pk.is_active ? 'active' : 'inactive hidden'
        } ${avail === 0 ? 'out of stock' : 'in stock'}`,
        scoreBoost: 4,
        raw: pk,
      });
    }

    for (const stk of stockItems) {
      const pk = packageMap.get(stk.package_id);
      const prod = pk ? productMap.get(pk.product_id) : undefined;
      const prodName = stk.packages?.products?.name || prod?.name || 'Product';
      const catName = prod?.category || 'Stock';
      const daysLabel = stk.packages?.days || pk?.days || '?';
      const secretVal =
        stk.item_type === 'key' || stk.item_type === 'custom'
          ? stk.key_value || ''
          : `${stk.username || ''}:${stk.password || ''}`;
      entries.push({
        id: `stk:${stk.id}`,
        kind: 'stock',
        scope: 'files',
        title: secretVal || `${stk.item_type} #${String(stk.id).slice(0, 6)}`,
        path: `${catName} / ${prodName} / ${daysLabel}d / ${stk.item_type}`,
        meta: stk.is_sold
          ? isBn
            ? 'বিক্রিত'
            : 'Sold'
          : isBn
            ? 'স্টকে আছে (কপি করতে ক্লিক)'
            : 'Available · Click copy',
        badgeText: stk.is_sold ? 'Sold' : 'Free',
        badgeTone: stk.is_sold ? 'muted' : 'accent',
        searchText: `${secretVal} ${prodName} ${catName} ${daysLabel}d ${stk.item_type} ${
          stk.is_sold ? 'sold' : 'free available unsold'
        } key credential stock`,
        scoreBoost: 3,
        raw: { ...stk, secretVal },
      });
    }

    for (const bnd of bundles) {
      entries.push({
        id: `bnd:${bnd.id}`,
        kind: 'bundle',
        scope: 'folders',
        title: bnd.name,
        path: `Bundles / ${bnd.name}`,
        meta: `৳${Number(bnd.price).toLocaleString()} · ${bnd.description || ''}`,
        badgeText: bnd.is_active ? 'Bundle' : 'Hidden',
        badgeTone: bnd.is_active ? 'accent' : 'muted',
        searchText: `${bnd.name} ${bnd.description || ''} ${bnd.price} bundle`,
        scoreBoost: 4,
        raw: bnd,
      });
    }

    for (const ord of orders) {
      const shortId = String(ord.id).slice(0, 8).toUpperCase();
      entries.push({
        id: `ord:${ord.id}`,
        kind: 'order',
        scope: 'activity',
        title: `Order #${shortId} · ${ord.users?.email || 'User'}`,
        path: `Orders / ${ord.source || 'package'} / #${shortId}`,
        meta: `৳${Number(ord.amount_paid || 0).toLocaleString()} · ${new Date(ord.created_at).toLocaleDateString()}`,
        badgeText: ord.status || 'completed',
        badgeTone:
          ord.status === 'completed'
            ? 'accent'
            : ord.status === 'pending'
              ? 'warn'
              : 'danger',
        searchText: `${ord.id} ${shortId} ${ord.users?.email || ''} ${ord.amount_paid} ${ord.source || ''} ${
          ord.status || ''
        } order`,
        scoreBoost: 2,
        raw: ord,
      });
    }

    for (const req of requests) {
      entries.push({
        id: `req:${req.id}`,
        kind: 'request',
        scope: 'activity',
        title: req.product_name,
        path: `Requests / ${req.users?.email || 'Customer'} / ${req.product_name}`,
        meta: req.note || (req.stat === 'pending' ? 'Awaiting restock' : 'Fulfilled'),
        badgeText: req.stat === 'pending' ? 'Pending' : 'Done',
        badgeTone: req.stat === 'pending' ? 'warn' : 'accent',
        searchText: `${req.product_name} ${req.note || ''} ${req.users?.email || ''} ${req.stat} request`,
        scoreBoost: 2,
        raw: req,
      });
    }

    for (const ann of announcements) {
      entries.push({
        id: `ann:${ann.id}`,
        kind: 'announcement',
        scope: 'notices',
        title: ann.title,
        path: `Announcements / ${ann.type} / ${ann.title}`,
        meta: ann.message,
        badgeText: ann.is_active ? ann.type : 'Off',
        badgeTone: !ann.is_active
          ? 'muted'
          : ann.type === 'emergency'
            ? 'danger'
            : ann.type === 'warning'
              ? 'warn'
              : 'accent',
        searchText: `${ann.title} ${ann.message} ${ann.type} ${ann.is_active ? 'active' : 'off'} announcement notice`,
        scoreBoost: 2,
        raw: ann,
      });
    }

    for (const sess of topupSessions) {
      const email = sess.user_email || sess.users?.email || 'User';
      const method = sess.mfs_type || sess.info_type || 'Gateway';
      const st = String(sess.status || 'pending').toLowerCase();
      const isSuccess = ['completed', 'complete', 'success', 'succeeded', 'paid'].includes(st);
      const isDeclined = ['failed', 'fail', 'declined', 'decline', 'cancelled', 'canceled', 'rejected', 'expired'].includes(st);
      entries.push({
        id: `top:${sess.id}`,
        kind: 'topup',
        scope: 'activity',
        title: `৳${Number(sess.amount || 0).toLocaleString()} · ${method} (${email})`,
        path: `Fund History / ${method} / ${sess.txn_id || sess.merchant_order_id || String(sess.id).slice(0, 8)}`,
        meta: `${new Date(sess.created_at).toLocaleString()} · ${isSuccess ? 'Successful' : isDeclined ? 'Declined' : 'Pending'}`,
        badgeText: isSuccess ? 'Successful' : isDeclined ? 'Declined' : 'Pending',
        badgeTone: isSuccess ? 'accent' : isDeclined ? 'danger' : 'warn',
        searchText: `${sess.txn_id || ''} ${sess.merchant_order_id || ''} ${email} ${method} ${sess.amount} ${st} ${isDeclined ? 'declined failed' : isSuccess ? 'successful' : 'pending'} add fund topup`,
        scoreBoost: 3,
        raw: sess,
      });
    }

    return entries;
  }, [
    categories,
    products,
    packages,
    stockItems,
    bundles,
    orders,
    requests,
    announcements,
    topupSessions,
    stockCountByPkg,
    productMap,
    packageMap,
    isBn,
  ]);

  const queryMatched = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    if (!tokens.length) {
      // File manager root view when query is empty: show top folders (Categories + Products + Pending items)
      return allEntries.filter(
        (e) =>
          e.kind === 'category' ||
          e.kind === 'product' ||
          (e.kind === 'request' && e.raw.stat === 'pending')
      );
    }

    return allEntries
      .map((entry) => {
        const hay = entry.searchText.toLowerCase();
        const allMatch = tokens.every((t) => hay.includes(t));
        if (!allMatch) return null;
        let rank = entry.scoreBoost;
        const lowerTitle = entry.title.toLowerCase();
        if (lowerTitle.startsWith(tokens[0])) rank += 12;
        else if (tokens.every((t) => lowerTitle.includes(t))) rank += 6;
        return { entry, rank };
      })
      .filter((x): x is { entry: SearchEntry; rank: number } => x !== null)
      .sort((a, b) => b.rank - a.rank)
      .map((x) => x.entry);
  }, [allEntries, query]);

  const scopeCounts = useMemo(() => {
    const counts: Record<SearchScope, number> = {
      all: queryMatched.length,
      folders: 0,
      packages: 0,
      files: 0,
      activity: 0,
      notices: 0,
    };
    queryMatched.forEach((e) => {
      counts[e.scope] += 1;
    });
    return counts;
  }, [queryMatched]);

  const visibleEntries = useMemo(() => {
    const list = scope === 'all' ? queryMatched : queryMatched.filter((e) => e.scope === scope);
    return list.slice(0, 60);
  }, [queryMatched, scope]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopy = (id: string, val: string) => {
    onCopyText(id, val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const toneColors: Record<NonNullable<SearchEntry['badgeTone']>, { bg: string; fg: string }> = {
    accent: { bg: 'var(--accent-s)', fg: 'var(--accent)' },
    warn: { bg: 'rgba(245,158,11,0.12)', fg: '#f59e0b' },
    danger: { bg: 'rgba(239,68,68,0.12)', fg: '#ef4444' },
    muted: { bg: 'var(--glass)', fg: 'var(--text-mute)' },
  };

  const renderEntryIcon = (entry: SearchEntry, isExpanded: boolean) => {
    switch (entry.kind) {
      case 'category':
        return isExpanded ? (
          <FolderOpen size={16} color="#f59e0b" />
        ) : (
          <Folder size={16} color="#f59e0b" />
        );
      case 'product':
        return entry.raw?.image_url ? (
          <img
            src={entry.raw.image_url}
            alt=""
            className="w-6 h-6 rounded object-cover shrink-0"
            style={{ border: '1px solid var(--line)' }}
          />
        ) : (
          <FolderOpen size={16} color="var(--accent)" />
        );
      case 'package':
        return <Layers size={15} color="var(--accent)" />;
      case 'stock':
        return <FileKey2 size={15} color={entry.raw?.is_sold ? 'var(--text-faint)' : '#38bdf8'} />;
      case 'bundle':
        return <Boxes size={15} color="#a78bfa" />;
      case 'order':
        return <ReceiptText size={15} color="#34d399" />;
      case 'request':
        return <Inbox size={15} color="#fbbf24" />;
      case 'announcement':
        return <Megaphone size={15} color="#f472b6" />;
      case 'topup':
        return <ReceiptText size={15} color={entry.badgeTone === 'danger' ? '#ef4444' : 'var(--accent)'} />;
      default:
        return <FileText size={15} />;
    }
  };

  const scopes: { key: SearchScope; label: string }[] = [
    { key: 'all', label: isBn ? 'সব' : 'All' },
    { key: 'folders', label: isBn ? 'ফোল্ডার' : 'Folders' },
    { key: 'packages', label: isBn ? 'প্যাকেজ' : 'Packages' },
    { key: 'files', label: isBn ? 'ফাইল / কী' : 'Keys' },
    { key: 'activity', label: isBn ? 'অর্ডার/লেনদেন' : 'Orders & Funds' },
    { key: 'notices', label: isBn ? 'ঘোষণা' : 'Notices' },
  ];

  return (
    <div ref={wrapRef} className="relative flex-1 min-w-0 max-w-md">
      {/* Unified Search Trigger Input */}
      <div
        className="flex items-center gap-2 px-2.5 h-9 rounded-lg cursor-text transition-colors"
        style={{
          background: open ? 'var(--bg-1)' : 'var(--input-bg)',
          border: `1px solid ${open ? 'var(--accent-g)' : 'var(--line-2)'}`,
        }}
        onClick={() => {
          setOpen(true);
          setTimeout(() => inputRef.current?.focus(), 10);
        }}
      >
        <Search size={14} style={{ color: open ? 'var(--accent)' : 'var(--text-faint)' }} className="shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          placeholder={
            isBn
              ? 'ইউনিফাইড সার্চ — ফোল্ডার, প্রোডাক্ট, কী, অর্ডার...'
              : 'Unified file search: products, packages, keys, orders...'
          }
          className="w-full bg-transparent border-none outline-none text-xs sm:text-[13px] min-w-0"
          style={{ color: 'var(--text)' }}
        />
        {query ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear unified search"
            className="p-0.5 rounded cursor-pointer shrink-0"
            style={{ color: 'var(--text-mute)', background: 'transparent', border: 'none' }}
          >
            <X size={13} />
          </button>
        ) : (
          <kbd
            className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0"
            style={{
              background: 'var(--glass)',
              border: '1px solid var(--line)',
              color: 'var(--text-faint)',
            }}
          >
            Ctrl+K
          </kbd>
        )}
      </div>

      {/* File Manager Search Explorer Panel */}
      {open && (
        <div
          className="fixed inset-x-3 top-[62px] sm:absolute sm:inset-x-auto sm:left-0 sm:top-[calc(100%+8px)] sm:w-[min(92vw,680px)] z-50 rounded-xl overflow-hidden flex flex-col"
          style={{
            background: 'var(--modal-bg)',
            border: '1px solid var(--line-2)',
            boxShadow: '0 24px 60px -12px rgba(0,0,0,0.55)',
            maxHeight: 'min(76vh, 560px)',
          }}
        >
          {/* Explorer Scope Tabs */}
          <div
            className="px-3 py-2 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0"
            style={{ borderBottom: '1px solid var(--line)', background: 'var(--bg-1)' }}
          >
            {scopes.map((s) => {
              const active = scope === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setScope(s.key)}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer flex items-center gap-1.5"
                  style={{
                    background: active ? 'var(--accent-s)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-mute)',
                    border: active ? '1px solid var(--accent-g)' : '1px solid transparent',
                  }}
                >
                  <span>{s.label}</span>
                  <span className="font-mono text-[10px] opacity-80">{scopeCounts[s.key]}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="ml-auto w-7 h-7 rounded-md flex items-center justify-center cursor-pointer shrink-0 sm:hidden"
              style={{
                background: 'var(--glass)',
                border: '1px solid var(--line)',
                color: 'var(--text-mute)',
              }}
            >
              <X size={13} />
            </button>
          </div>

          {/* File Explorer Tree / List */}
          <div className="overflow-y-auto flex-1 divide-y" style={{ borderColor: 'var(--line)' }}>
            {visibleEntries.length === 0 ? (
              <div className="p-8 text-center">
                <div className="text-sm font-medium" style={{ color: 'var(--text-dim)' }}>
                  {isBn ? 'কিছু পাওয়া যায়নি' : 'No matching folders or files'}
                </div>
                <div className="text-xs mt-1" style={{ color: 'var(--text-mute)' }}>
                  {isBn
                    ? 'প্রোডাক্ট নাম, দিন (30d), দাম, কী বা ইমেইল দিয়ে খুঁজুন।'
                    : 'Try searching by product name, duration (30d), price, key value, or email.'}
                </div>
              </div>
            ) : (
              visibleEntries.map((entry) => {
                const isExpandable =
                  entry.kind === 'category' || entry.kind === 'product' || entry.kind === 'package';
                const isExpanded = Boolean(expandedIds[entry.id]);
                const tone = toneColors[entry.badgeTone || 'muted'];

                const childPackages =
                  entry.kind === 'product'
                    ? packages.filter((pk) => pk.product_id === entry.raw.id)
                    : [];
                const childProducts =
                  entry.kind === 'category'
                    ? products.filter((p) => p.category === entry.raw.name)
                    : [];
                const childStock =
                  entry.kind === 'package'
                    ? stockItems.filter((s) => s.package_id === entry.raw.id).slice(0, 12)
                    : [];

                return (
                  <div key={entry.id} style={{ borderBottom: '1px solid var(--line)' }}>
                    <div
                      className="px-3 py-2.5 flex items-center gap-2.5 transition-colors hover:bg-white/[0.02]"
                    >
                      {isExpandable ? (
                        <button
                          type="button"
                          onClick={() => toggleExpand(entry.id)}
                          aria-label="Expand folder"
                          className="w-6 h-6 rounded flex items-center justify-center cursor-pointer shrink-0"
                          style={{
                            background: 'var(--glass)',
                            border: '1px solid var(--line)',
                            color: 'var(--text-mute)',
                          }}
                        >
                          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </button>
                      ) : (
                        <div className="w-6 shrink-0" />
                      )}

                      <div className="shrink-0 flex items-center justify-center">
                        {renderEntryIcon(entry, isExpanded)}
                      </div>

                      <div
                        className="min-w-0 flex-1 cursor-pointer"
                        onClick={() => {
                          if (entry.kind === 'category') {
                            onNavigateTab('products', { filter: entry.raw.name });
                            setOpen(false);
                          } else if (entry.kind === 'product') {
                            onEditProduct(entry.raw);
                            setOpen(false);
                          } else if (entry.kind === 'package') {
                            onEditPackage(entry.raw);
                            setOpen(false);
                          } else if (entry.kind === 'stock') {
                            if (entry.raw.secretVal) {
                              handleCopy(entry.id, entry.raw.secretVal);
                            }
                          } else if (entry.kind === 'order') {
                            onNavigateTab('orders', { search: String(entry.raw.id).slice(0, 8) });
                            setOpen(false);
                          } else if (entry.kind === 'request') {
                            onNavigateTab('requests', { search: entry.raw.product_name });
                            setOpen(false);
                          } else if (entry.kind === 'announcement') {
                            onEditAnnouncement(entry.raw);
                            setOpen(false);
                          } else if (entry.kind === 'topup') {
                            onNavigateTab('transactions', {
                              search: entry.raw.txn_id || entry.raw.merchant_order_id || String(entry.raw.amount || ''),
                            });
                            setOpen(false);
                          }
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs sm:text-[13px] font-semibold truncate" style={{ color: 'var(--text)' }}>
                            {highlightMatch(entry.title, query)}
                          </span>
                          {entry.badgeText && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                              style={{ background: tone.bg, color: tone.fg }}
                            >
                              {entry.badgeText}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] mt-0.5">
                          <span className="font-mono truncate max-w-full" style={{ color: 'var(--text-faint)' }}>
                            {highlightMatch(entry.path, query)}
                          </span>
                          <span style={{ color: 'var(--text-mute)' }}>· {entry.meta}</span>
                        </div>
                      </div>

                      {/* Direct Inline Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        {entry.kind === 'product' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onAddPackage(entry.raw.id);
                                setOpen(false);
                              }}
                              title="Add Package"
                              className="px-2 py-1 rounded text-[11px] font-medium cursor-pointer hidden sm:inline-flex items-center gap-1"
                              style={{
                                background: 'var(--glass)',
                                border: '1px solid var(--line)',
                                color: 'var(--text-dim)',
                              }}
                            >
                              <Plus size={11} /> Pkg
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onEditProduct(entry.raw);
                                setOpen(false);
                              }}
                              title="Edit Product"
                              className="w-7 h-7 rounded flex items-center justify-center cursor-pointer"
                              style={{
                                background: 'var(--glass)',
                                border: '1px solid var(--line)',
                                color: 'var(--text-dim)',
                              }}
                            >
                              <Edit2 size={12} />
                            </button>
                          </>
                        )}

                        {entry.kind === 'package' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onAddStock(entry.raw.id);
                                setOpen(false);
                              }}
                              title="Add Stock"
                              className="px-2 py-1 rounded text-[11px] font-medium cursor-pointer hidden sm:inline-flex items-center gap-1"
                              style={{
                                background: 'var(--accent-s)',
                                border: '1px solid var(--accent-g)',
                                color: 'var(--accent)',
                              }}
                            >
                              <Plus size={11} /> Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => onTogglePackage(entry.raw.id, entry.raw.is_active)}
                              title="Toggle Active"
                              className="px-2 py-1 rounded text-[10px] font-semibold cursor-pointer"
                              style={{
                                background: entry.raw.is_active ? 'var(--accent-s)' : 'var(--glass)',
                                border: '1px solid var(--line)',
                                color: entry.raw.is_active ? 'var(--accent)' : 'var(--text-mute)',
                              }}
                            >
                              {entry.raw.is_active ? 'On' : 'Off'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onEditPackage(entry.raw);
                                setOpen(false);
                              }}
                              title="Edit Package"
                              className="w-7 h-7 rounded flex items-center justify-center cursor-pointer"
                              style={{
                                background: 'var(--glass)',
                                border: '1px solid var(--line)',
                                color: 'var(--text-dim)',
                              }}
                            >
                              <Edit2 size={12} />
                            </button>
                          </>
                        )}

                        {entry.kind === 'stock' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCopy(entry.id, entry.raw.secretVal || '')}
                              title="Copy"
                              className="w-7 h-7 rounded flex items-center justify-center cursor-pointer"
                              style={{
                                background: copiedId === entry.id ? 'var(--accent-s)' : 'var(--glass)',
                                border: '1px solid var(--line)',
                                color: copiedId === entry.id ? 'var(--accent)' : 'var(--text-dim)',
                              }}
                            >
                              {copiedId === entry.id ? <Check size={12} /> : <Copy size={12} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onNavigateTab('stock', { search: entry.raw.secretVal || '' });
                                setOpen(false);
                              }}
                              title="Open in Stock Vault"
                              className="w-7 h-7 rounded flex items-center justify-center cursor-pointer"
                              style={{
                                background: 'var(--glass)',
                                border: '1px solid var(--line)',
                                color: 'var(--text-mute)',
                              }}
                            >
                              <ArrowUpRight size={12} />
                            </button>
                          </>
                        )}

                        {entry.kind === 'request' && entry.raw.stat === 'pending' && (
                          <button
                            type="button"
                            onClick={() => onDoneRequest(entry.raw.id)}
                            title="Mark Done"
                            className="px-2 py-1 rounded text-[11px] font-medium cursor-pointer inline-flex items-center gap-1"
                            style={{
                              background: 'var(--accent-s)',
                              border: '1px solid var(--accent-g)',
                              color: 'var(--accent)',
                            }}
                          >
                            <CheckCircle size={11} /> Done
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Expanded Tree Children (True File-Manager Sub-items) */}
                    {isExpanded && entry.kind === 'category' && (
                      <div
                        className="pl-10 pr-3 pb-2.5 flex flex-col gap-1"
                        style={{ background: 'var(--bg)' }}
                      >
                        {childProducts.length === 0 ? (
                          <div className="text-[11px] py-1" style={{ color: 'var(--text-faint)' }}>
                            Empty folder
                          </div>
                        ) : (
                          childProducts.map((cp) => (
                            <div
                              key={cp.id}
                              onClick={() => {
                                onEditProduct(cp);
                                setOpen(false);
                              }}
                              className="px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer text-xs"
                              style={{ background: 'var(--glass)', border: '1px solid var(--line)' }}
                            >
                              <span className="flex items-center gap-2 min-w-0 truncate" style={{ color: 'var(--text-dim)' }}>
                                <FolderOpen size={13} color="var(--accent)" className="shrink-0" />
                                <span className="truncate">{cp.name}</span>
                              </span>
                              <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--text-mute)' }}>
                                {packages.filter((pk) => pk.product_id === cp.id).length} pkgs
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {isExpanded && entry.kind === 'product' && (
                      <div
                        className="pl-10 pr-3 pb-2.5 flex flex-col gap-1"
                        style={{ background: 'var(--bg)' }}
                      >
                        {childPackages.length === 0 ? (
                          <div className="text-[11px] py-1 flex items-center justify-between" style={{ color: 'var(--text-faint)' }}>
                            <span>No packages inside this product folder</span>
                            <button
                              type="button"
                              onClick={() => {
                                onAddPackage(entry.raw.id);
                                setOpen(false);
                              }}
                              className="text-[11px] font-semibold cursor-pointer"
                              style={{ color: 'var(--accent)', background: 'none', border: 'none' }}
                            >
                              + Add Package
                            </button>
                          </div>
                        ) : (
                          childPackages.map((cpk) => {
                            const cAvail = stockCountByPkg[cpk.id] || 0;
                            return (
                              <div
                                key={cpk.id}
                                className="px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs"
                                style={{ background: 'var(--glass)', border: '1px solid var(--line)' }}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    onEditPackage(cpk);
                                    setOpen(false);
                                  }}
                                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                                  style={{ background: 'none', border: 'none', color: 'var(--text-dim)' }}
                                >
                                  <Layers size={13} color="var(--accent)" className="shrink-0" />
                                  <span className="font-mono">{cpk.days} Days</span>
                                  <span className="font-mono font-semibold" style={{ color: 'var(--accent)' }}>
                                    ৳{Number(cpk.price).toLocaleString()}
                                  </span>
                                </button>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className="font-mono text-[11px]"
                                    style={{ color: cAvail > 0 ? 'var(--accent)' : '#ef4444' }}
                                  >
                                    {cAvail} stock
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onAddStock(cpk.id);
                                      setOpen(false);
                                    }}
                                    className="px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer"
                                    style={{
                                      background: 'var(--accent-s)',
                                      color: 'var(--accent)',
                                      border: '1px solid var(--accent-g)',
                                    }}
                                  >
                                    + Stock
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {isExpanded && entry.kind === 'package' && (
                      <div
                        className="pl-10 pr-3 pb-2.5 flex flex-col gap-1"
                        style={{ background: 'var(--bg)' }}
                      >
                        {childStock.length === 0 ? (
                          <div className="text-[11px] py-1" style={{ color: 'var(--text-faint)' }}>
                            No stock files in this package
                          </div>
                        ) : (
                          childStock.map((cs) => {
                            const val =
                              cs.item_type === 'key' || cs.item_type === 'custom'
                                ? cs.key_value || ''
                                : `${cs.username || ''}:${cs.password || ''}`;
                            const cid = `child-stk:${cs.id}`;
                            return (
                              <div
                                key={cs.id}
                                className="px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs"
                                style={{ background: 'var(--glass)', border: '1px solid var(--line)' }}
                              >
                                <span className="flex items-center gap-2 min-w-0 font-mono truncate" style={{ color: 'var(--text-dim)' }}>
                                  <FileKey2 size={12} color={cs.is_sold ? 'var(--text-faint)' : '#38bdf8'} className="shrink-0" />
                                  <span className="truncate">{val}</span>
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className="text-[10px]"
                                    style={{ color: cs.is_sold ? 'var(--text-faint)' : 'var(--accent)' }}
                                  >
                                    {cs.is_sold ? 'Sold' : 'Free'}
                                  </span>
                                  {val && (
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(cid, val)}
                                      className="p-1 rounded cursor-pointer"
                                      style={{
                                        background: 'var(--bg-1)',
                                        border: '1px solid var(--line)',
                                        color: copiedId === cid ? 'var(--accent)' : 'var(--text-mute)',
                                      }}
                                    >
                                      {copiedId === cid ? <Check size={11} /> : <Copy size={11} />}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
