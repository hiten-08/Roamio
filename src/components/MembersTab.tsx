import React, { useCallback, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Link as LinkIcon,
  Shield,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { MemberRole, SCHEMA_LIMITS, Trip, TripMember } from '../types/tripsplit';
import { formatUserFacingError } from '../lib/firebase';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';

interface MembersTabProps {
  trip: Trip;
  members: TripMember[];
  currentMember: TripMember | null;
  isAdmin: boolean;
  onAddCompanion: (displayName: string, joinedAt: string, role: MemberRole) => Promise<void>;
  onUpdateMember: (
    member: TripMember,
    updates: Partial<Pick<TripMember, 'role' | 'status' | 'joinedAt' | 'leftAt' | 'displayName'>>
  ) => Promise<void>;
  onLeaveSelf: (leftAtIso: string) => Promise<void>;
}

export function MembersTab({
  trip,
  members,
  currentMember,
  isAdmin,
  onAddCompanion,
  onUpdateMember,
  onLeaveSelf,
}: MembersTabProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Add companion modal
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newJoinAt, setNewJoinAt] = useState(`${trip.startDate}T09:00`);
  const [newRole, setNewRole] = useState<MemberRole>('member');

  // Edit member modal
  const [editingMember, setEditingMember] = useState<TripMember | null>(null);
  const [editRole, setEditRole] = useState<MemberRole>('member');
  const [editJoinedAt, setEditJoinedAt] = useState('');
  const [editLeftAt, setEditLeftAt] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'left'>('active');

  // Leave self 2-step confirmation
  const [confirmLeaveSelf, setConfirmLeaveSelf] = useState(false);
  const [leavingBusy, setLeavingBusy] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addDialogRef = useRef<HTMLDivElement>(null);
  const editDialogRef = useRef<HTMLDivElement>(null);
  const closeAddDialog = useCallback(() => setShowAdd(false), []);
  const closeEditDialog = useCallback(() => setEditingMember(null), []);
  useAccessibleDialog(showAdd, closeAddDialog, addDialogRef);
  useAccessibleDialog(Boolean(editingMember), closeEditDialog, editDialogRef);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?join=${trip.joinCode}`
      : `?join=${trip.joinCode}`;

  const copyText = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch {
      setError('Clipboard access unavailable. Copy the code manually.');
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const normalized = newJoinAt.length === 16 ? `${newJoinAt}:00` : newJoinAt;
      await onAddCompanion(
        newName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        normalized,
        newRole
      );
      setShowAdd(false);
      setNewName('');
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to add member.'));
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (m: TripMember) => {
    setEditingMember(m);
    setEditRole(m.role);
    setEditStatus(m.status);
    setEditJoinedAt(m.joinedAt.slice(0, 16));
    setEditLeftAt(m.leftAt ? m.leftAt.slice(0, 16) : '');
    setError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    const normalizedJoin = editJoinedAt.length === 16 ? `${editJoinedAt}:00` : editJoinedAt;
    const normalizedLeft =
      editStatus === 'left'
        ? editLeftAt
          ? editLeftAt.length === 16
            ? `${editLeftAt}:00`
            : editLeftAt
          : new Date().toISOString().slice(0, 19)
        : '';

    if (normalizedLeft && Date.parse(normalizedLeft) < Date.parse(normalizedJoin)) {
      setError('Leave timestamp cannot be earlier than join timestamp.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onUpdateMember(editingMember, {
        role: editRole,
        status: editStatus,
        joinedAt: normalizedJoin,
        leftAt: normalizedLeft,
      });
      setEditingMember(null);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to update member.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmLeaveSelf = async () => {
    setLeavingBusy(true);
    setError(null);
    try {
      await onLeaveSelf(new Date().toISOString().slice(0, 19));
      setConfirmLeaveSelf(false);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update your membership status.'));
    } finally {
      setLeavingBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Members & Participation Timeline</h2>
          <p className="text-sm text-slate-300 mt-0.5">
            Track join dates, early exits, and Trip Admin permissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {currentMember && currentMember.status === 'active' && !isAdmin && trip.status === 'active' && (
            confirmLeaveSelf ? (
              <div className="inline-flex items-center gap-2 bg-rose-950/70 border border-rose-400/30 px-3 py-1.5 rounded-lg">
                <span className="text-xs text-rose-100">Mark yourself as left now?</span>
                <button
                  type="button"
                  disabled={leavingBusy}
                  onClick={() => void handleConfirmLeaveSelf()}
                  className="px-2.5 py-1 text-xs font-semibold bg-rose-600 text-white rounded hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                >
                  {leavingBusy ? 'Leaving...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  disabled={leavingBusy}
                  onClick={() => setConfirmLeaveSelf(false)}
                  className="px-2 py-1 text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmLeaveSelf(true)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white/5 border border-rose-400/40 text-rose-200 text-sm font-medium rounded-lg hover:bg-rose-500/15 cursor-pointer"
              >
                <UserMinus className="w-4 h-4" />
                Leave Trip Now
              </button>
            )
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setNewJoinAt(`${trip.startDate}T09:00`);
                setError(null);
                setShowAdd(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 shadow-lg shadow-orange-500/20 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Add Traveler
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-rose-950/75 border border-rose-400/30 text-rose-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-semibold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Shareable Invite Box */}
      <div className="bg-slate-900/75 backdrop-blur-xl border border-indigo-400/25 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-[0_18px_40px_rgba(2,6,23,0.4)]">
        <div>
          <div className="text-xs text-orange-300 font-medium mb-1">
            Invite Travelers Anytime (Late Joiners Supported)
          </div>
          <h3 className="text-lg font-bold text-white">Share Join Code or Invitation Link</h3>
          <p className="text-xs text-slate-300 mt-1">
            New members joining mid-trip are automatically excluded from expenses dated prior to their join time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="bg-slate-950/80 border border-white/15 rounded-lg px-4 py-2 font-mono text-sm font-bold tracking-wider text-orange-300">
            {trip.joinCode}
          </div>
          <button
            type="button"
            aria-live="polite"
            onClick={() => void copyText(trip.joinCode, 'code')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-slate-900 text-xs font-semibold rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedCode ? 'Copied Code' : 'Copy Code'}
          </button>
          <button
            type="button"
            aria-live="polite"
            onClick={() => void copyText(inviteUrl, 'link')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-orange-500 text-white text-xs font-semibold rounded-lg hover:bg-orange-600 cursor-pointer"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <LinkIcon className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied Link' : 'Copy Invite Link'}
          </button>
        </div>
      </div>

      {/* Members Table */}
      <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl overflow-x-auto shadow-[0_18px_40px_rgba(2,6,23,0.4)]">
        <table aria-label="Trip members" className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-semibold text-slate-300">
              <th scope="col" className="py-3.5 px-5">Member</th>
              <th scope="col" className="py-3.5 px-4">Role</th>
              <th scope="col" className="py-3.5 px-4">Status</th>
              <th scope="col" className="py-3.5 px-4">Joined At</th>
              <th scope="col" className="py-3.5 px-4">Left At</th>
              {isAdmin && <th scope="col" className="py-3.5 px-5 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10 text-sm">
            {members.map((m) => (
              <tr key={m.id} className="hover:bg-white/[0.04]">
                <td className="py-3.5 px-5">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0 ring-2 ring-white/15"
                      style={{ backgroundColor: m.avatarColor }}
                    >
                      {m.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="font-semibold text-white">{m.displayName}</div>
                      <div className="text-xs text-slate-400">
                        {m.uid ? 'Verified Account' : 'Companion / Group Slot'}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-4">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-200">
                    {m.role === 'admin' && <Shield className="w-3.5 h-3.5 text-orange-400" />}
                    {m.role === 'admin' ? 'Trip Admin' : 'Member'}
                  </span>
                </td>
                <td className="py-3.5 px-4">
                  <span
                    className={`text-xs font-semibold ${
                      m.status === 'active' ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {m.status === 'active' ? 'Active' : 'Left / Inactive'}
                  </span>
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-slate-300 tabular-nums">
                  {m.joinedAt.slice(0, 16).replace('T', ' ')}
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-slate-400 tabular-nums">
                  {m.leftAt ? m.leftAt.slice(0, 16).replace('T', ' ') : '—'}
                </td>
                {isAdmin && (
                  <td className="py-3.5 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => openEditModal(m)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white/5 border border-white/12 rounded-lg text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Manage
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Companion Modal */}
      {showAdd && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-traveler-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            ref={addDialogRef}
            className="bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl max-w-md w-full p-6 shadow-2xl text-slate-100"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="add-traveler-title" className="text-lg font-bold text-white">Add Traveler to Group</h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div>
                <label htmlFor="add-traveler-name" className="block text-xs font-semibold text-slate-300 mb-1">
                  Traveler Name
                </label>
                <input
                  id="add-traveler-name"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                  placeholder="e.g., Neha Sharma"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="add-traveler-joined" className="block text-xs font-semibold text-slate-300 mb-1">
                  Join Date & Time
                </label>
                <input
                  id="add-traveler-joined"
                  type="datetime-local"
                  required
                  value={newJoinAt}
                  onChange={(e) => setNewJoinAt(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-xs font-mono [color-scheme:dark]"
                />
              </div>
              <div>
                <label htmlFor="add-traveler-role" className="block text-xs font-semibold text-slate-300 mb-1">
                  Role
                </label>
                <select
                  id="add-traveler-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as MemberRole)}
                  className="w-full px-3 py-2 bg-slate-950/80 border border-white/15 text-white rounded-lg text-sm"
                >
                  <option value="member" className="bg-slate-900 text-white">Member</option>
                  <option value="admin" className="bg-slate-900 text-white">Trip Admin</option>
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold bg-orange-500 text-white rounded-lg hover:bg-orange-600 cursor-pointer"
                >
                  {saving ? 'Adding...' : 'Add Traveler'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Member Modal */}
      {editingMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manage-member-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            ref={editDialogRef}
            className="bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl max-w-md w-full p-6 shadow-2xl text-slate-100"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="manage-member-title" className="text-lg font-bold text-white">
                Manage {editingMember.displayName}
              </h2>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="manage-member-role" className="block text-xs font-semibold text-slate-300 mb-1">
                    Role
                  </label>
                  <select
                    id="manage-member-role"
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as MemberRole)}
                    className="w-full px-3 py-2 bg-slate-950/80 border border-white/15 text-white rounded-lg text-sm"
                  >
                    <option value="member" className="bg-slate-900 text-white">Member</option>
                    <option value="admin" className="bg-slate-900 text-white">Trip Admin</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="manage-member-status" className="block text-xs font-semibold text-slate-300 mb-1">
                    Membership Status
                  </label>
                  <select
                    id="manage-member-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'left')}
                    className="w-full px-3 py-2 bg-slate-950/80 border border-white/15 text-white rounded-lg text-sm"
                  >
                    <option value="active" className="bg-slate-900 text-white">Active</option>
                    <option value="left" className="bg-slate-900 text-white">Left / Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="manage-member-joined" className="block text-xs font-semibold text-slate-300 mb-1">
                  Joined At
                </label>
                <input
                  id="manage-member-joined"
                  type="datetime-local"
                  required
                  value={editJoinedAt}
                  onChange={(e) => setEditJoinedAt(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-xs font-mono [color-scheme:dark]"
                />
              </div>

              {editStatus === 'left' && (
                <div>
                  <label htmlFor="manage-member-left" className="block text-xs font-semibold text-slate-300 mb-1">
                    Left / Inactive Effective Timestamp
                  </label>
                  <input
                    id="manage-member-left"
                    type="datetime-local"
                    required
                    value={editLeftAt}
                    onChange={(e) => setEditLeftAt(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-xs font-mono [color-scheme:dark]"
                  />
                  <p className="text-xs text-slate-400 mt-1">
                    Expenses dated after this point will exclude this member automatically.
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold bg-orange-500 text-white rounded-lg hover:bg-orange-600 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
