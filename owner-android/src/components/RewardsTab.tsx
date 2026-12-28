import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Gift,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SAMPLE_LAUNDRY_REWARDS, type RewardItem } from '../lib/supabase';

interface RewardsTabProps {
  rewards: RewardItem[];
  onAddReward: (reward: {
    stamps_required: number;
    title: string;
    description: string;
  }) => Promise<boolean>;
  onUpdateReward: (id: string, patch: Partial<RewardItem>) => Promise<boolean>;
  onDeleteReward: (id: string) => Promise<boolean>;
  onLoadSampleRewards: () => Promise<boolean>;
}

export function RewardsTab({
  rewards,
  onAddReward,
  onUpdateReward,
  onDeleteReward,
  onLoadSampleRewards,
}: RewardsTabProps) {
  const [newStamps, setNewStamps] = useState(5);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [adding, setAdding] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    stamps_required: 5,
    title: '',
    description: '',
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sorted = [...rewards].sort((a, b) => a.stamps_required - b.stamps_required);
  const activeRewards = sorted.filter((r) => r.is_active);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || adding) return;
    setAdding(true);
    try {
      const ok = await onAddReward({
        stamps_required: Math.max(1, Math.floor(newStamps)),
        title: newTitle.trim(),
        description: newDesc.trim(),
      });
      if (ok) {
        setNewTitle('');
        setNewDesc('');
        setNewStamps(10);
      }
    } finally {
      setAdding(false);
    }
  };

  const handleLoadSamples = async () => {
    if (loadingSamples) return;
    setLoadingSamples(true);
    try {
      await onLoadSampleRewards();
    } finally {
      setLoadingSamples(false);
    }
  };

  const startEdit = (r: RewardItem) => {
    setConfirmDeleteId(null);
    setEditingId(r.id);
    setEditDraft({
      stamps_required: r.stamps_required,
      title: r.title,
      description: r.description || '',
    });
  };

  const saveEdit = async (id: string) => {
    if (!editDraft.title.trim() || busyId) return;
    setBusyId(id);
    try {
      const ok = await onUpdateReward(id, {
        stamps_required: Math.max(1, Math.floor(editDraft.stamps_required)),
        title: editDraft.title.trim(),
        description: editDraft.description.trim() || null,
      });
      if (ok) setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const toggleActive = async (r: RewardItem) => {
    if (busyId) return;
    setBusyId(r.id);
    try {
      await onUpdateReward(r.id, { is_active: !r.is_active });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const ok = await onDeleteReward(id);
      if (ok) setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Customer Roadmap Preview */}
      <section
        className="overflow-hidden rounded-[24px] p-5 text-white shadow-sm"
        style={{ background: 'linear-gradient(140deg, #12664C 0%, #093B2C 100%)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.12em] text-[#F5B041] uppercase">
              <Gift className="h-3.5 w-3.5" />
              Customer Rewards Ladder
            </p>
            <h2 className="mt-1 font-display text-xl font-extrabold tracking-tight">
              {activeRewards.length} Active {activeRewards.length === 1 ? 'Reward' : 'Rewards'}
            </h2>
            <p className="mt-0.5 text-xs text-emerald-100/85">
              These milestones appear live on the customer loyalty card, QR poster, and Redeem menu.
            </p>
          </div>
        </div>

        {activeRewards.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {activeRewards.map((r) => (
              <div
                key={r.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/20"
              >
                <span className="tabular-nums rounded-full bg-[#F5B041] px-1.5 py-0.5 text-[10.5px] font-extrabold text-[#093B2C]">
                  {r.stamps_required}
                </span>
                <span>{r.title}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-2xl bg-black/20 p-3.5 text-xs text-emerald-50/90">
            <p>No active rewards yet — customers only see raw stamp counts right now.</p>
            <button
              type="button"
              disabled={loadingSamples}
              onClick={handleLoadSamples}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#F5B041] px-3.5 py-2 text-xs font-extrabold text-[#093B2C] transition hover:bg-[#FBD37A] disabled:opacity-60 cursor-pointer"
            >
              {loadingSamples ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Load Sample Laundry Rewards ({SAMPLE_LAUNDRY_REWARDS.length})</span>
            </button>
          </div>
        )}
      </section>

      {/* Rewards List & Inline Editor */}
      <section className="panel-card rounded-[24px] p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-extrabold text-[#151916]">
              Edit Reward Milestones
            </h3>
            <p className="text-xs text-[#6C766E]">
              Tap Edit to change stamps, name, or promo details anytime.
            </p>
          </div>

          {sorted.length === 0 && (
            <span className="rounded-full bg-[#FEF6E6] px-2.5 py-1 text-[10.5px] font-bold text-[#B54708]">
              Empty
            </span>
          )}
        </div>

        {sorted.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#C2C8BE] bg-[#F9FAF8] px-4 py-6 text-center">
            <Gift className="mx-auto h-7 w-7 text-[#98A19A]" />
            <p className="mt-2 text-sm font-bold text-[#475049]">Add your first reward below</p>
            <p className="mt-0.5 text-xs text-[#6C766E]">
              Examples: Free Fold (3 stamps), ₱50 Discount (5), Free Dry / Spin (8), Free Wash Load (10).
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {sorted.map((r) => {
              const isEditing = editingId === r.id;
              const isConfirmDelete = confirmDeleteId === r.id;

              return (
                <li
                  key={r.id}
                  className="rounded-2xl border p-4 transition"
                  style={
                    r.is_active
                      ? { background: '#FFFFFF', borderColor: '#DDE1DA' }
                      : { background: '#F4F5F3', borderColor: '#D0D5CC' }
                  }
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-[90px_1fr] gap-2">
                        <div>
                          <label className="mb-1 block text-[10px] font-bold tracking-wide text-[#475049] uppercase">
                            Stamps
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={editDraft.stamps_required}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                stamps_required: Math.max(1, parseInt(e.target.value, 10) || 1),
                              }))
                            }
                            className="w-full rounded-xl border border-[#C2C8BE] bg-white px-3 py-2 text-center tabular-nums text-sm font-extrabold text-[#151916] focus:border-[#0F5A43] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-bold tracking-wide text-[#475049] uppercase">
                            Reward Title
                          </label>
                          <input
                            type="text"
                            value={editDraft.title}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, title: e.target.value }))
                            }
                            className="w-full rounded-xl border border-[#C2C8BE] bg-white px-3 py-2 text-sm font-semibold text-[#151916] focus:border-[#0F5A43] focus:outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold tracking-wide text-[#475049] uppercase">
                          Description
                        </label>
                        <input
                          type="text"
                          placeholder="Short details for customers"
                          value={editDraft.description}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, description: e.target.value }))
                          }
                          className="w-full rounded-xl border border-[#C2C8BE] bg-white px-3 py-2 text-sm text-[#151916] focus:border-[#0F5A43] focus:outline-none"
                        />
                      </div>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="btn-secondary flex-1 rounded-xl py-2.5 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => saveEdit(r.id)}
                          className="btn-primary flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold cursor-pointer"
                        >
                          {busyId === r.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#F5B041]" />
                          )}
                          <span>Save Changes</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <div
                            className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl tabular-nums ${
                              r.is_active
                                ? 'bg-[#E6F2ED] text-[#0F5A43]'
                                : 'bg-[#ECEEE9] text-[#6C766E]'
                            }`}
                          >
                            <span className="font-display text-lg leading-none font-extrabold">
                              {r.stamps_required}
                            </span>
                            <span className="text-[9px] font-bold tracking-wider uppercase">
                              {r.stamps_required === 1 ? 'Stamp' : 'Stamps'}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <div className="font-display text-[15px] font-bold text-[#151916]">
                              {r.title}
                            </div>
                            {r.description && (
                              <p className="mt-0.5 text-xs leading-snug text-[#6C766E]">
                                {r.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => toggleActive(r)}
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                            r.is_active
                              ? 'bg-[#E6F2ED] text-[#0F5A43]'
                              : 'bg-[#ECEEE9] text-[#6C766E]'
                          }`}
                        >
                          {r.is_active ? 'Active' : 'Paused'}
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-end gap-2 border-t border-[#ECEEE9] pt-2.5">
                        {isConfirmDelete ? (
                          <>
                            <span className="mr-auto text-xs font-semibold text-[#B42318]">
                              Delete this reward?
                            </span>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-[#C2C8BE] bg-white px-2.5 py-1.5 text-xs font-bold text-[#475049] cursor-pointer"
                            >
                              Keep
                            </button>
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => handleDelete(r.id)}
                              className="btn-danger rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                            >
                              {busyId === r.id ? 'Deleting...' : 'Delete'}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(r)}
                              className="btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(r.id)}
                              className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-[#FEF3F2] px-3 py-1.5 text-xs font-bold text-[#B42318] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Add New Reward Form */}
      <form onSubmit={handleCreate} className="panel-card rounded-[24px] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEF6E6] text-[#B54708]">
            <Plus className="h-4 w-4" />
          </span>
          <h3 className="font-display text-base font-extrabold text-[#151916]">
            Add New Reward
          </h3>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { label: 'Free Fold (3)', stamps: 3, title: 'Free Fold' },
            { label: '₱50 Discount (5)', stamps: 5, title: '₱50 Discount' },
            { label: 'Free Dry / Spin (8)', stamps: 8, title: 'Free Dry / Spin' },
            { label: 'Free Wash (10)', stamps: 10, title: 'Free Wash Load' },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setNewStamps(preset.stamps);
                setNewTitle(preset.title);
              }}
              className="rounded-lg border border-[#C2C8BE] bg-[#F4F5F3] px-2.5 py-1 text-[11px] font-bold text-[#475049] hover:border-[#0F5A43] hover:text-[#0F5A43] cursor-pointer"
            >
              + {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-[90px_1fr] gap-2">
          <input
            type="number"
            min={1}
            max={100}
            required
            aria-label="Stamps required"
            placeholder="Stamps"
            value={newStamps}
            onChange={(e) => setNewStamps(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3 py-2.5 text-center tabular-nums text-sm font-extrabold text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            required
            aria-label="Reward title"
            placeholder="e.g. Free Wash Load"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm font-medium text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
          />
        </div>

        <input
          type="text"
          aria-label="Reward description"
          placeholder="Description (optional, e.g. Up to 8kg regular load)"
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
        />

        <button
          type="submit"
          disabled={adding}
          className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
        >
          {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 text-[#F5B041]" />}
          <span>Add Reward Milestone</span>
        </button>
      </form>
    </div>
  );
}
