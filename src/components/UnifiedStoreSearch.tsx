import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Folder,
  FolderOpen,
  Layers,
  Boxes,
  ChevronRight,
  ChevronDown,
  ArrowUpRight,
  X,
} from 'lucide-react';
import type { Category, CustomBundle, Package, Product } from '../types';

type StoreScope = 'all' | 'categories' | 'products' | 'packages' | 'bundles';

export interface UnifiedStoreSearchProps {
  variant: 'inline' | 'modal';
  isBn: boolean;
  categories: Category[];
  products: Product[];
  packages: Package[];
  bundles: CustomBundle[];
  stockCounts: Record<string, number>;
  query?: string;
  onQueryChange?: (q: string) => void;
  onSelectCategory?: (categoryName: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
}

interface StoreEntry {
  id: string;
  kind: 'category' | 'product' | 'package' | 'bundle';
  scope: Exclude<StoreScope, 'all'>;
  title: string;
  path: string;
  meta: string;
  badgeText: string;
  badgeTone: 'accent' | 'danger' | 'muted';
  searchText: string;
  rankBoost: number;
  raw: any;
}

function highlightText(text: string, query: string) {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (!tokens.length || !text) return text;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    tokens.some((t) => part.toLowerCase() === t) ? (
      <mark
        key={idx}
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
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function UnifiedStoreSearch({
  variant,
  isBn,
  categories,
  products,
  packages,
  bundles,
  stockCounts,
  query: controlledQuery,
  onQueryChange,
  onSelectCategory,
  isOpen = false,
  onClose,
}: UnifiedStoreSearchProps) {
  const navigate = useNavigate();
  const [internalQuery, setInternalQuery] = useState('');
  const [inlineFocused, setInlineFocused] = useState(false);
  const [scope, setScope] = useState<StoreScope>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const query = controlledQuery !== undefined ? controlledQuery : internalQuery;
  const setQuery = (val: string) => {
    if (onQueryChange) onQueryChange(val);
    else setInternalQuery(val);
  };

  useEffect(() => {
    if (variant === 'modal' && isOpen) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [variant, isOpen]);

  useEffect(() => {
    if (variant !== 'inline' || !inlineFocused) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setInlineFocused(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [variant, inlineFocused]);

  useEffect(() => {
    if (variant !== 'modal' || !isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [variant, isOpen, onClose]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const allEntries = useMemo<StoreEntry[]>(() => {
    const list: StoreEntry[] = [];

    for (const cat of categories) {
      const catProds = products.filter((p) => p.category === cat.name);
      list.push({
        id: `cat:${cat.id}`,
        kind: 'category',
        scope: 'categories',
        title: cat.name,
        path: `Root / ${cat.name}`,
        meta: `${catProds.length} ${isBn ? 'টি প্রোডাক্ট' : 'products'}`,
        badgeText: isBn ? 'ফোল্ডার' : 'Folder',
        badgeTone: 'accent',
        searchText: `${cat.name} ${cat.slug} category folder`,
        rankBoost: 5,
        raw: cat,
      });
    }

    for (const prod of products) {
      const prodPkgs = packages.filter((pk) => pk.product_id === prod.id);
      const totalStock = prodPkgs.reduce((sum, pk) => sum + (stockCounts[pk.id] || 0), 0);
      const minPrice = prodPkgs.length ? Math.min(...prodPkgs.map((pk) => Number(pk.price))) : null;
      list.push({
        id: `prod:${prod.id}`,
        kind: 'product',
        scope: 'products',
        title: prod.name,
        path: `${prod.category || 'Catalog'} / ${prod.name}`,
        meta: `${prodPkgs.length} ${isBn ? 'প্যাকেজ' : 'pkgs'}${
          minPrice !== null ? ` · ${isBn ? 'শুরু' : 'from'} ৳${minPrice.toLocaleString()}` : ''
        }`,
        badgeText: totalStock > 0 ? (isBn ? 'স্টক আছে' : 'In Stock') : isBn ? 'স্টক শেষ' : 'Out of Stock',
        badgeTone: totalStock > 0 ? 'accent' : 'danger',
        searchText: `${prod.name} ${prod.category || ''} ${prod.description || ''} product`,
        rankBoost: 6,
        raw: prod,
      });
    }

    for (const pk of packages) {
      const prod = productMap.get(pk.product_id);
      if (!prod) continue;
      const avail = stockCounts[pk.id] || 0;
      list.push({
        id: `pkg:${pk.id}`,
        kind: 'package',
        scope: 'packages',
        title: `${prod.name} — ${pk.days} ${isBn ? 'দিন' : 'Days'}`,
        path: `${prod.category || 'Catalog'} / ${prod.name} / ${pk.days}d`,
        meta: `৳${Number(pk.price).toLocaleString()} · ${avail} ${isBn ? 'টি স্টকে' : 'available'}`,
        badgeText: avail > 0 ? `৳${Number(pk.price).toLocaleString()}` : isBn ? 'শেষ' : 'Out',
        badgeTone: avail > 0 ? 'accent' : 'danger',
        searchText: `${prod.name} ${prod.category || ''} ${pk.days}d ${pk.days} days ৳${pk.price} ${pk.price} package`,
        rankBoost: 4,
        raw: { ...pk, product: prod },
      });
    }

    for (const bnd of bundles) {
      list.push({
        id: `bnd:${bnd.id}`,
        kind: 'bundle',
        scope: 'bundles',
        title: bnd.name,
        path: `Bundles / ${bnd.name}`,
        meta: `৳${Number(bnd.price).toLocaleString()} · ${bnd.description || ''}`,
        badgeText: isBn ? 'বান্ডেল' : 'Bundle',
        badgeTone: 'accent',
        searchText: `${bnd.name} ${bnd.description || ''} ${bnd.price} bundle`,
        rankBoost: 4,
        raw: bnd,
      });
    }

    return list;
  }, [categories, products, packages, bundles, stockCounts, productMap, isBn]);

  const matched = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    if (!tokens.length) {
      return allEntries.filter(
        (e) => e.kind === 'category' || e.kind === 'product' || e.kind === 'bundle'
      );
    }

    return allEntries
      .map((entry) => {
        const hay = entry.searchText.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return null;
        let rank = entry.rankBoost;
        const lowerTitle = entry.title.toLowerCase();
        if (lowerTitle.startsWith(tokens[0])) rank += 10;
        else if (tokens.every((t) => lowerTitle.includes(t))) rank += 5;
        return { entry, rank };
      })
      .filter((x): x is { entry: StoreEntry; rank: number } => x !== null)
      .sort((a, b) => b.rank - a.rank)
      .map((x) => x.entry);
  }, [allEntries, query]);

  const scopeCounts = useMemo(() => {
    const counts: Record<StoreScope, number> = {
      all: matched.length,
      categories: 0,
      products: 0,
      packages: 0,
      bundles: 0,
    };
    matched.forEach((e) => {
      counts[e.scope] += 1;
    });
    return counts;
  }, [matched]);

  const visibleEntries = useMemo(() => {
    const list = scope === 'all' ? matched : matched.filter((e) => e.scope === scope);
    return list.slice(0, 45);
  }, [matched, scope]);

  const openEntry = (entry: StoreEntry) => {
    if (entry.kind === 'category') {
      if (onSelectCategory) {
        onSelectCategory(entry.raw.name);
        setInlineFocused(false);
        onClose?.();
      } else {
        navigate(`/?category=${encodeURIComponent(entry.raw.name)}`);
        onClose?.();
      }
    } else if (entry.kind === 'product') {
      navigate(`/topup/${entry.raw.id}`);
      setInlineFocused(false);
      onClose?.();
    } else if (entry.kind === 'package') {
      navigate(`/topup/${entry.raw.product_id}`);
      setInlineFocused(false);
      onClose?.();
    } else if (entry.kind === 'bundle') {
      navigate('/bundles');
      setInlineFocused(false);
      onClose?.();
    }
  };

  const scopes: { key: StoreScope; label: string }[] = [
    { key: 'all', label: isBn ? 'সব' : 'All' },
    { key: 'categories', label: isBn ? 'ফোল্ডার' : 'Folders' },
    { key: 'products', label: isBn ? 'প্রোডাক্ট' : 'Products' },
    { key: 'packages', label: isBn ? 'প্যাকেজ' : 'Packages' },
    { key: 'bundles', label: isBn ? 'বান্ডেল' : 'Bundles' },
  ];

  const renderExplorerBody = () => (
    <div
      className="rounded-2xl overflow-hidden flex flex-col"
      style={{
        background: 'var(--modal-bg)',
        border: '1px solid var(--line-2)',
        boxShadow: '0 22px 54px -12px rgba(0,0,0,0.45)',
        maxHeight: variant === 'modal' ? 'min(72vh, 520px)' : 'min(62vh, 430px)',
      }}
    >
      {/* Scope Filter Chips */}
      <div
        className="px-3 py-2 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0"
        style={{ background: 'var(--bg-1)', borderBottom: '1px solid var(--line)' }}
      >
        {scopes.map((s) => {
          const active = scope === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setScope(s.key)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer flex items-center gap-1.5"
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
        {variant === 'inline' && (
          <button
            type="button"
            onClick={() => setInlineFocused(false)}
            className="ml-auto px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer shrink-0"
            style={{
              background: 'var(--glass)',
              border: '1px solid var(--line)',
              color: 'var(--text-mute)',
            }}
          >
            {isBn ? 'বন্ধ' : 'Hide'}
          </button>
        )}
      </div>

      {/* File Manager Tree List */}
      <div className="overflow-y-auto flex-1 divide-y" style={{ borderColor: 'var(--line)' }}>
        {visibleEntries.length === 0 ? (
          <div className="p-8 text-center">
            <div className="text-sm font-semibold" style={{ color: 'var(--text-dim)' }}>
              {isBn ? 'কোনো ফোল্ডার বা প্রোডাক্ট পাওয়া যায়নি' : 'No matching folders or files'}
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--text-mute)' }}>
              {isBn
                ? 'প্রোডাক্টের নাম, মেয়াদ (30d), দাম বা ক্যাটাগরি দিয়ে খুঁজুন।'
                : 'Search by product, duration (30d), price, or category.'}
            </div>
          </div>
        ) : (
          visibleEntries.map((entry) => {
            const isExpandable = entry.kind === 'category' || entry.kind === 'product';
            const isExp = Boolean(expanded[entry.id]);

            const childProducts =
              entry.kind === 'category'
                ? products.filter((p) => p.category === entry.raw.name)
                : [];
            const childPackages =
              entry.kind === 'product'
                ? packages.filter((pk) => pk.product_id === entry.raw.id)
                : [];

            return (
              <div key={entry.id} style={{ borderBottom: '1px solid var(--line)' }}>
                <div className="px-3 py-2.5 flex items-center gap-2.5">
                  {isExpandable ? (
                    <button
                      type="button"
                      onClick={() => setExpanded((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))}
                      aria-label="Expand folder"
                      className="w-6 h-6 rounded flex items-center justify-center cursor-pointer shrink-0"
                      style={{
                        background: 'var(--glass)',
                        border: '1px solid var(--line)',
                        color: 'var(--text-mute)',
                      }}
                    >
                      {isExp ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                  ) : (
                    <div className="w-6 shrink-0" />
                  )}

                  <div className="shrink-0 flex items-center justify-center">
                    {entry.kind === 'category' ? (
                      isExp ? <FolderOpen size={16} color="#f59e0b" /> : <Folder size={16} color="#f59e0b" />
                    ) : entry.kind === 'product' ? (
                      entry.raw.image_url ? (
                        <img
                          src={entry.raw.image_url}
                          alt=""
                          className="w-6 h-6 rounded object-cover"
                          style={{ border: '1px solid var(--line)' }}
                        />
                      ) : (
                        <FolderOpen size={16} color="var(--accent)" />
                      )
                    ) : entry.kind === 'package' ? (
                      <Layers size={15} color="var(--accent)" />
                    ) : (
                      <Boxes size={15} color="#a78bfa" />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => openEntry(entry)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                    style={{ background: 'none', border: 'none', padding: 0 }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs sm:text-[13px] font-semibold truncate" style={{ color: 'var(--text)' }}>
                        {highlightText(entry.title, query)}
                      </span>
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                        style={{
                          background:
                            entry.badgeTone === 'danger' ? 'rgba(239,68,68,0.12)' : 'var(--accent-s)',
                          color: entry.badgeTone === 'danger' ? '#ef4444' : 'var(--accent)',
                        }}
                      >
                        {entry.badgeText}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] mt-0.5">
                      <span className="font-mono truncate max-w-full" style={{ color: 'var(--text-faint)' }}>
                        {highlightText(entry.path, query)}
                      </span>
                      <span style={{ color: 'var(--text-mute)' }}>· {entry.meta}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEntry(entry)}
                    aria-label="Open item"
                    className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer shrink-0"
                    style={{
                      background: 'var(--glass)',
                      border: '1px solid var(--line)',
                      color: 'var(--text-mute)',
                    }}
                  >
                    <ArrowUpRight size={13} />
                  </button>
                </div>

                {/* Expanded Folder Children */}
                {isExp && entry.kind === 'category' && (
                  <div className="pl-10 pr-3 pb-2.5 flex flex-col gap-1" style={{ background: 'var(--bg)' }}>
                    {childProducts.map((cp) => (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => {
                          navigate(`/topup/${cp.id}`);
                          setInlineFocused(false);
                          onClose?.();
                        }}
                        className="px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs text-left cursor-pointer"
                        style={{
                          background: 'var(--glass)',
                          border: '1px solid var(--line)',
                          color: 'var(--text-dim)',
                        }}
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          <FolderOpen size={13} color="var(--accent)" className="shrink-0" />
                          <span className="truncate">{cp.name}</span>
                        </span>
                        <span className="font-mono text-[11px] shrink-0" style={{ color: 'var(--text-mute)' }}>
                          {packages.filter((pk) => pk.product_id === cp.id).length} pkgs
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {isExp && entry.kind === 'product' && (
                  <div className="pl-10 pr-3 pb-2.5 flex flex-col gap-1" style={{ background: 'var(--bg)' }}>
                    {childPackages.length === 0 ? (
                      <div className="text-[11px] py-1" style={{ color: 'var(--text-faint)' }}>
                        {isBn ? 'কোনো প্যাকেজ নেই' : 'No packages yet'}
                      </div>
                    ) : (
                      childPackages.map((cpk) => {
                        const avail = stockCounts[cpk.id] || 0;
                        return (
                          <button
                            key={cpk.id}
                            type="button"
                            onClick={() => {
                              navigate(`/topup/${entry.raw.id}`);
                              setInlineFocused(false);
                              onClose?.();
                            }}
                            className="px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs text-left cursor-pointer"
                            style={{
                              background: 'var(--glass)',
                              border: '1px solid var(--line)',
                              color: 'var(--text-dim)',
                            }}
                          >
                            <span className="flex items-center gap-2">
                              <Layers size={12} color="var(--accent)" />
                              <span className="font-mono">{cpk.days} {isBn ? 'দিন' : 'Days'}</span>
                              <span className="font-mono font-bold" style={{ color: 'var(--accent)' }}>
                                ৳{Number(cpk.price).toLocaleString()}
                              </span>
                            </span>
                            <span
                              className="font-mono text-[10px]"
                              style={{ color: avail > 0 ? 'var(--accent)' : '#ef4444' }}
                            >
                              {avail > 0 ? `${avail} in stock` : isBn ? 'স্টক নেই' : 'Out'}
                            </span>
                          </button>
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
  );

  if (variant === 'modal') {
    if (!isOpen) return null;
    return (
      <div
        className="fixed inset-0 z-[120] flex items-start justify-center p-3 sm:p-6 pt-16 sm:pt-20"
        style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <div className="w-full max-w-2xl flex flex-col gap-2">
          <div
            className="flex items-center gap-2.5 px-3.5 h-12 rounded-2xl"
            style={{
              background: 'var(--modal-bg)',
              border: '1px solid var(--accent-g)',
              boxShadow: '0 12px 36px rgba(0,0,0,0.4)',
            }}
          >
            <Search size={16} style={{ color: 'var(--accent)' }} className="shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isBn
                  ? 'ফোল্ডার, প্রোডাক্ট, প্যাকেজ (30d), দাম বা বান্ডেল খুঁজুন...'
                  : 'Unified file search: categories, products, packages (30d), bundles...'
              }
              className="flex-1 bg-transparent border-none outline-none text-sm"
              style={{ color: 'var(--text)' }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1 rounded-md cursor-pointer"
                style={{ color: 'var(--text-mute)', background: 'transparent', border: 'none' }}
              >
                <X size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="px-2 py-1 rounded-lg text-[11px] font-mono cursor-pointer"
              style={{
                background: 'var(--glass)',
                border: '1px solid var(--line)',
                color: 'var(--text-mute)',
              }}
            >
              ESC
            </button>
          </div>
          {renderExplorerBody()}
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative mb-3">
      <div className="relative">
        <Search
          size={15}
          style={{
            position: 'absolute',
            left: 13,
            top: '50%',
            transform: 'translateY(-50%)',
            color: inlineFocused ? 'var(--accent)' : 'var(--text-faint)',
            pointerEvents: 'none',
          }}
        />
        <input
          ref={inputRef}
          type="search"
          placeholder={
            isBn
              ? 'ইউনিফাইড সার্চ — ফোল্ডার, প্রোডাক্ট, প্যাকেজ (30d), দাম বা বান্ডেল...'
              : 'Unified file search: folders, products, packages, bundles...'
          }
          value={query}
          onFocus={() => setInlineFocused(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!inlineFocused) setInlineFocused(true);
          }}
          className="lumen-input-plain"
          style={{ paddingLeft: '2.35rem', paddingRight: query ? '2.4rem' : '0.875rem' }}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            style={{
              position: 'absolute',
              right: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'var(--glass)',
              border: '1px solid var(--line)',
              borderRadius: 6,
              padding: 4,
              cursor: 'pointer',
              color: 'var(--text-mute)',
              display: 'flex',
            }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      {(inlineFocused || query.trim().length > 0) && (
        <div className="mt-2">{renderExplorerBody()}</div>
      )}
    </div>
  );
}
