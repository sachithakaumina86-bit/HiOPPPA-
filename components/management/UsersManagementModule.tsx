'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Link2,
  Lock,
  Mail,
  Pencil,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  DirectorProvisioningError,
  linkExistingDirectorProfile,
  provisionDirectorAccount,
  subscribeDirectorProfiles,
  triggerDirectorPasswordReset,
  updateDirectorProfile,
  validateDirectorPasswordStrength,
} from '@/lib/director-provisioning';
import {
  createDefaultDirectorPermissions,
  MODULE_DEFINITIONS,
  sanitizeDirectorPermissions,
} from '@/lib/rbac';
import { isValidEmail, toSafeUserMessage } from '@/lib/security';
import {
  DirectorModuleKey,
  DirectorPermissions,
  DirectorProfile,
  PermissionAction,
} from '@/lib/types';

function PermissionMatrixEditor({
  value,
  onChange,
}: {
  value: DirectorPermissions;
  onChange: (next: DirectorPermissions) => void;
}) {
  const operationalModules = MODULE_DEFINITIONS.filter((m) => !m.ownerOnly);
  const ownerModules = MODULE_DEFINITIONS.filter((m) => m.ownerOnly);

  const toggleAction = (
    moduleKey: DirectorModuleKey,
    action: PermissionAction,
    checked: boolean
  ) => {
    const current = value[moduleKey];
    const updatedMod = { ...current, [action]: checked };
    if (action === 'view' && !checked) {
      updatedMod.create = false;
      updatedMod.edit = false;
      updatedMod.delete = false;
      updatedMod.approve = false;
      updatedMod.export = false;
    } else if (action !== 'view' && checked) {
      updatedMod.view = true;
    }
    onChange(
      sanitizeDirectorPermissions({
        ...value,
        [moduleKey]: updatedMod,
      })
    );
  };

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto border border-[#e6ebe6] rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
            <tr>
              <th className="py-2.5 px-3 font-extrabold">Operational Module</th>
              <th className="py-2.5 px-2 text-center font-extrabold">View</th>
              <th className="py-2.5 px-2 text-center font-extrabold">Create</th>
              <th className="py-2.5 px-2 text-center font-extrabold">Edit</th>
              <th className="py-2.5 px-2 text-center font-extrabold">Delete</th>
              <th className="py-2.5 px-2 text-center font-extrabold">Approve</th>
              <th className="py-2.5 px-2 text-center font-extrabold">Export</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e6ebe6]">
            {operationalModules.map((mod) => {
              const perm = value[mod.key];
              return (
                <tr key={mod.key} className="hover:bg-[#f5f7f5]/60">
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-[#171c18]">{mod.label}</div>
                    <div className="text-[10px] text-[#717a6d]">{mod.group}</div>
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(perm?.view)}
                      onChange={(e) => toggleAction(mod.key, 'view', e.target.checked)}
                      className="accent-[#1b5e20] w-4 h-4 cursor-pointer"
                    />
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(perm?.create)}
                      onChange={(e) => toggleAction(mod.key, 'create', e.target.checked)}
                      className="accent-[#1b5e20] w-4 h-4 cursor-pointer"
                    />
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(perm?.edit)}
                      onChange={(e) => toggleAction(mod.key, 'edit', e.target.checked)}
                      className="accent-[#1b5e20] w-4 h-4 cursor-pointer"
                    />
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(perm?.delete)}
                      onChange={(e) => toggleAction(mod.key, 'delete', e.target.checked)}
                      className="accent-[#1b5e20] w-4 h-4 cursor-pointer"
                    />
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    {mod.supportsApprove ? (
                      <input
                        type="checkbox"
                        checked={Boolean(perm?.approve)}
                        onChange={(e) => toggleAction(mod.key, 'approve', e.target.checked)}
                        className="accent-[#1b5e20] w-4 h-4 cursor-pointer"
                      />
                    ) : (
                      <span className="text-[#c1c9be]">&mdash;</span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-center">
                    {mod.supportsExport ? (
                      <input
                        type="checkbox"
                        checked={Boolean(perm?.export)}
                        onChange={(e) => toggleAction(mod.key, 'export', e.target.checked)}
                        className="accent-[#1b5e20] w-4 h-4 cursor-pointer"
                      />
                    ) : (
                      <span className="text-[#c1c9be]">&mdash;</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Owner-Locked Governance Modules */}
      <div className="p-3.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#1b5e20]">
          <Lock className="w-3.5 h-3.5" />
          <span>Owner-Only Governance Modules (Always Locked for Directors)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ownerModules.map((mod) => (
            <div
              key={mod.key}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-[#e6ebe6] text-xs"
            >
              <span className="font-semibold text-[#4a554a]">{mod.label}</span>
              <span className="px-2 py-0.5 rounded bg-[#ffdad6]/50 text-[#93000a] text-[10px] font-bold uppercase">
                Locked
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UsersManagementModule() {
  const { user, role } = useAdminAuth();
  const [directors, setDirectors] = useState<DirectorProfile[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDept, setNewDept] = useState('Operations & Logistics');
  const [newPhone, setNewPhone] = useState('');
  const [newActive, setNewActive] = useState(true);
  const [sendWelcomeReset, setSendWelcomeReset] = useState(false);
  const [newPerms, setNewPerms] = useState<DirectorPermissions>(
    createDefaultDirectorPermissions()
  );
  const [creating, setCreating] = useState(false);
  const [createModalError, setCreateModalError] = useState<string | null>(null);
  const [existingAccountConflict, setExistingAccountConflict] = useState<{
    email: string;
    hasProfile: boolean;
    createdUid?: string;
    existingProfile?: DirectorProfile;
  } | null>(null);
  const [sendingConflictReset, setSendingConflictReset] = useState(false);

  // Edit modal state
  const [editingDirector, setEditingDirector] = useState<DirectorProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editPerms, setEditPerms] = useState<DirectorPermissions>(
    createDefaultDirectorPermissions()
  );
  const [savingEdit, setSavingEdit] = useState(false);
  const [editModalError, setEditModalError] = useState<string | null>(null);

  // Link existing Firebase user modal
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUid, setLinkUid] = useState('');
  const [linkEmail, setLinkEmail] = useState('');
  const [linkName, setLinkName] = useState('');
  const [linkDept, setLinkDept] = useState('Operations');
  const [linkPhone, setLinkPhone] = useState('');
  const [linkActive, setLinkActive] = useState(true);
  const [linkPerms, setLinkPerms] = useState<DirectorPermissions>(
    createDefaultDirectorPermissions()
  );
  const [savingLink, setSavingLink] = useState(false);
  const [linkModalError, setLinkModalError] = useState<string | null>(null);

  const [busyUid, setBusyUid] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeDirectorProfiles(setDirectors, (msg) => setError(msg));
    return () => unsub();
  }, []);

  if (role !== 'owner' || !user) {
    return null;
  }

  const actor = { uid: user.uid, email: user.email || 'hioppa.lk@gmail.com' };

  const clearCreatePasswords = () => {
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const resetCreateModal = () => {
    setCreateOpen(false);
    setNewEmail('');
    clearCreatePasswords();
    setNewName('');
    setNewDept('Operations & Logistics');
    setNewPhone('');
    setNewActive(true);
    setSendWelcomeReset(false);
    setNewPerms(createDefaultDirectorPermissions());
    setCreateModalError(null);
    setExistingAccountConflict(null);
  };

  const handleCreateDirector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreateModalError(null);
    setExistingAccountConflict(null);
    setError(null);
    setNotice(null);

    const cleanName = newName.trim();
    const cleanEmail = newEmail.trim().toLowerCase();

    if (cleanName.length < 2) {
      setCreateModalError('Please enter the Director full name (at least 2 characters).');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setCreateModalError('Please enter a valid Director email address.');
      return;
    }

    const pwdError = validateDirectorPasswordStrength(newPassword, confirmPassword);
    if (pwdError) {
      setCreateModalError(pwdError);
      return;
    }

    // Pre-check loaded Director roster for existing email before calling Firebase Auth
    const matchingProfile = directors.find(
      (d) => d.email.trim().toLowerCase() === cleanEmail
    );
    if (matchingProfile) {
      clearCreatePasswords();
      setExistingAccountConflict({
        email: cleanEmail,
        hasProfile: true,
        existingProfile: matchingProfile,
      });
      setCreateModalError(
        `A Director account profile already exists for ${cleanEmail}. No duplicate profile was created.`
      );
      return;
    }

    setCreating(true);
    try {
      const created = await provisionDirectorAccount({
        email: cleanEmail,
        password: newPassword,
        confirmPassword,
        displayName: cleanName,
        department: newDept,
        phone: newPhone,
        active: newActive,
        permissions: newPerms,
        sendWelcomeResetEmail: sendWelcomeReset,
        actor,
      });
      clearCreatePasswords();
      setNotice(
        `Provisioned Director account for ${created.email} (${created.displayName}) — status: ${
          created.active ? 'Active' : 'Inactive'
        }. Owner session remains active.`
      );
      resetCreateModal();
    } catch (err) {
      if (err instanceof DirectorProvisioningError) {
        if (err.code === 'AUTH_EMAIL_ALREADY_EXISTS') {
          clearCreatePasswords();
          setExistingAccountConflict({
            email: err.email || cleanEmail,
            hasProfile: false,
          });
          setCreateModalError(err.message);
          return;
        }
        if (err.code === 'PROFILE_WRITE_FAILED') {
          clearCreatePasswords();
          setExistingAccountConflict({
            email: err.email || cleanEmail,
            hasProfile: false,
            createdUid: err.createdUid,
          });
          setCreateModalError(err.message);
          return;
        }
        if (err.code === 'PROFILE_ALREADY_EXISTS') {
          clearCreatePasswords();
          setExistingAccountConflict({
            email: err.email || cleanEmail,
            hasProfile: true,
            existingProfile: err.existingProfile,
          });
          setCreateModalError(err.message);
          return;
        }
        setCreateModalError(err.message);
        return;
      }
      setCreateModalError(toSafeUserMessage(err, 'Unable to create Director account.'));
    } finally {
      setCreating(false);
    }
  };

  const handleConflictSendReset = async () => {
    if (!existingAccountConflict || sendingConflictReset) return;
    setSendingConflictReset(true);
    setCreateModalError(null);
    try {
      await triggerDirectorPasswordReset(existingAccountConflict.email, actor);
      setNotice(
        `Sent Firebase password reset email to ${existingAccountConflict.email}. They can securely set their own new password via the inbox link.`
      );
      resetCreateModal();
    } catch (err) {
      setCreateModalError(toSafeUserMessage(err, 'Unable to send password reset email.'));
    } finally {
      setSendingConflictReset(false);
    }
  };

  const handleConflictSwitchToLink = () => {
    if (!existingAccountConflict) return;
    const targetEmail = existingAccountConflict.email;
    const targetUid = existingAccountConflict.createdUid || '';
    const carryName = newName.trim();
    const carryDept = newDept.trim() || 'Operations';
    const carryPhone = newPhone.trim();
    const carryActive = newActive;
    const carryPerms = sanitizeDirectorPermissions(newPerms);

    resetCreateModal();
    setLinkUid(targetUid);
    setLinkEmail(targetEmail);
    setLinkName(carryName);
    setLinkDept(carryDept);
    setLinkPhone(carryPhone);
    setLinkActive(carryActive);
    setLinkPerms(carryPerms);
    setLinkModalError(null);
    setLinkOpen(true);
  };

  const openEditModal = (dir: DirectorProfile) => {
    setEditingDirector(dir);
    setEditName(dir.displayName);
    setEditDept(dir.department || 'Operations');
    setEditPhone(dir.phone || '');
    setEditActive(dir.active);
    setEditPerms(sanitizeDirectorPermissions(dir.permissions));
    setEditModalError(null);
    setError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDirector || savingEdit) return;
    setSavingEdit(true);
    setEditModalError(null);
    setError(null);
    setNotice(null);
    try {
      await updateDirectorProfile({
        existing: editingDirector,
        displayName: editName,
        department: editDept,
        phone: editPhone,
        active: editActive,
        permissions: editPerms,
        actor,
      });
      setNotice(
        `Updated permissions & status (${editActive ? 'Active' : 'Inactive'}) for Director ${editingDirector.email}.`
      );
      setEditingDirector(null);
    } catch (err) {
      setEditModalError(toSafeUserMessage(err, 'Unable to update Director profile.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (dir: DirectorProfile) => {
    setBusyUid(dir.uid);
    setError(null);
    setNotice(null);
    try {
      await updateDirectorProfile({
        existing: dir,
        active: !dir.active,
        actor,
      });
      setNotice(
        `${!dir.active ? 'Reactivated' : 'Deactivated'} Director account (${dir.email}).`
      );
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update Director active status.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handlePasswordReset = async (dir: DirectorProfile) => {
    setBusyUid(dir.uid);
    setError(null);
    setNotice(null);
    try {
      await triggerDirectorPasswordReset(dir.email, actor);
      setNotice(`Sent Firebase password reset email to ${dir.email}.`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to send password reset email.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleLinkExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingLink) return;
    setSavingLink(true);
    setLinkModalError(null);
    setError(null);
    setNotice(null);
    try {
      await linkExistingDirectorProfile({
        uid: linkUid,
        email: linkEmail,
        displayName: linkName,
        department: linkDept,
        phone: linkPhone,
        active: linkActive,
        permissions: linkPerms,
        actor,
      });
      setNotice(
        `Linked existing Firebase Authentication user ${linkEmail} as Director (status: ${
          linkActive ? 'Active' : 'Inactive'
        }).`
      );
      setLinkOpen(false);
      setLinkUid('');
      setLinkEmail('');
      setLinkName('');
      setLinkPhone('');
      setLinkActive(true);
      setLinkPerms(createDefaultDirectorPermissions());
    } catch (err) {
      setLinkModalError(toSafeUserMessage(err, 'Unable to link existing Director account.'));
    } finally {
      setSavingLink(false);
    }
  };

  return (
    <div className="space-y-6">
      {(notice || error) && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            error
              ? 'bg-[#ffdad6]/60 border-[#ba1a1a]/30 text-[#93000a]'
              : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
          }`}
        >
          <span className="flex items-center gap-2">
            {error ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{error || notice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header & Controls */}
      <div className="bg-white rounded-2xl border border-[#a5d6a7] p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1b5e20] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Owner-Only User Management &amp; Director Access Control
            </h2>
            <p className="text-xs text-[#4a554a]">
              Provision Director credentials, enforce granular module permissions, or deactivate access anytime.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setLinkModalError(null);
              setLinkActive(true);
              setLinkPerms(createDefaultDirectorPermissions());
              setLinkOpen(true);
            }}
            className="h-9 px-3.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold text-[#171c18] inline-flex items-center gap-1.5"
          >
            <Link2 className="w-3.5 h-3.5 text-[#388e3c]" />
            <span>Link Existing User</span>
          </button>
          <button
            type="button"
            onClick={() => {
              clearCreatePasswords();
              setCreateModalError(null);
              setExistingAccountConflict(null);
              setNewPerms(createDefaultDirectorPermissions());
              setNewActive(true);
              setCreateOpen(true);
            }}
            className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create Director Account</span>
          </button>
        </div>
      </div>

      {/* Starter Tier Honest Architecture Notice */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex items-start gap-3">
        <Info className="w-5 h-5 text-[#1b5e20] shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-[#4a554a] leading-relaxed">
          <p className="font-extrabold text-[#171c18]">
            Starter Tier Authentication &amp; Role Security Notice
          </p>
          <p>
            Creating a Director provisions Email/Password credentials via a secondary in-memory Firebase Auth
            session (keeping your Owner session signed in) and writes an Owner-signed{' '}
            <code className="font-mono text-[#1b5e20]">directorProfiles</code> record enforced by Firestore Security Rules.
            Directors can never read all user profiles or modify their own roles/permissions, and{' '}
            <strong>Users &amp; Director Access</strong> remains permanently Owner-only while modules such as Walk-in Office Sales, Finance, Company Expenses, Business Settings, and Audit Logs start with No Access until you explicitly grant them.
          </p>
          <p>
            <strong>Deactivation vs. Permanent Auth Deletion:</strong> Toggling <em>Deactivate</em> immediately blocks
            Director sign-in and all Firestore database operations. Permanently deleting an unused login account from
            Firebase Authentication requires Firebase Console &rarr; Authentication &rarr; Users (because server-side
            Admin SDK user deletion requires Cloud Billing / IAM upgrade).
          </p>
        </div>
      </div>

      {/* Owner Primary Governance Summary */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-full bg-[#e8f5e9] border border-[#81c784] text-[#1b5e20] font-extrabold text-sm flex items-center justify-center">
            O
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-[#171c18]">HI OPPA Business Owner</span>
              <span className="px-2 py-0.5 rounded bg-[#1b5e20] text-white text-[10px] font-bold uppercase">
                Primary Owner
              </span>
            </div>
            <p className="text-xs text-[#4a554a]">{user.email} &bull; Unrestricted Access to Owner, Website CMS &amp; Finance</p>
          </div>
        </div>
        <span className="text-[11px] font-bold text-[#388e3c]">
          Verified via cryptographic token &amp; Firestore security rules
        </span>
      </div>

      {/* Director Roster */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
            Director Accounts ({directors.length})
          </h3>
          <span className="text-xs text-[#4a554a]">
            {directors.filter((d) => d.active).length} active &bull;{' '}
            {directors.filter((d) => !d.active).length} deactivated
          </span>
        </div>

        {directors.length === 0 ? (
          <div className="py-14 text-center px-4 space-y-2">
            <UserCheck className="w-8 h-8 text-[#81c784] mx-auto" />
            <p className="text-sm font-bold text-[#171c18]">No Director accounts created yet</p>
            <p className="text-xs text-[#4a554a]">
              Click &ldquo;Create Director Account&rdquo; above to grant a Director login and tailored operational permissions.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#e6ebe6]">
            {directors.map((dir) => {
              const enabledModules = MODULE_DEFINITIONS.filter(
                (m) => !m.ownerOnly && dir.permissions?.[m.key]?.view
              );
              const isBusy = busyUid === dir.uid;

              return (
                <div
                  key={dir.uid}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f5f7f5]/50"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[#171c18]">
                        {dir.displayName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          dir.active
                            ? 'bg-[#e8f5e9] text-[#1b5e20] border border-[#a5d6a7]'
                            : 'bg-[#ffdad6]/70 text-[#93000a]'
                        }`}
                      >
                        {dir.active ? 'Active' : 'Deactivated'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[10px] font-bold text-[#4a554a]">
                        {dir.department || 'Operations'}
                      </span>
                    </div>
                    <p className="text-xs text-[#4a554a]">
                      {dir.email} {dir.phone ? `• ${dir.phone}` : ''}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {enabledModules.map((m) => (
                        <span
                          key={m.key}
                          className="px-2 py-0.5 rounded bg-[#f5f7f5] border border-[#e6ebe6] text-[10px] font-semibold text-[#171c18]"
                        >
                          {m.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(dir)}
                      className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#1b5e20]" />
                      <span>Permissions</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handlePasswordReset(dir)}
                      className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#388e3c]" />
                      <span>Reset Password</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(dir)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50 ${
                        dir.active
                          ? 'border border-[#ba1a1a]/30 bg-[#ffdad6]/40 hover:bg-[#ffdad6]/70 text-[#93000a]'
                          : 'bg-[#1b5e20] hover:bg-[#388e3c] text-white'
                      }`}
                    >
                      {dir.active ? (
                        <>
                          <UserX className="w-3.5 h-3.5" />
                          <span>Deactivate</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Reactivate</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Director Account Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={resetCreateModal} />
          <form
            onSubmit={handleCreateDirector}
            noValidate
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  Create New Director Workspace Account
                </h3>
                <p className="text-xs text-[#4a554a]">
                  Provisions Firebase Email/Password authentication using an isolated secondary session so your Owner login stays active.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close create director modal"
                onClick={resetCreateModal}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createModalError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs text-[#93000a] space-y-2.5"
              >
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{createModalError}</span>
                </div>

                {existingAccountConflict && (
                  <div className="pt-2 border-t border-[#ba1a1a]/20 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={sendingConflictReset}
                      onClick={() => void handleConflictSendReset()}
                      className="px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>
                        {sendingConflictReset
                          ? 'Sending Reset Link...'
                          : 'Send Password Reset Email'}
                      </span>
                    </button>
                    {existingAccountConflict.hasProfile &&
                    existingAccountConflict.existingProfile ? (
                      <button
                        type="button"
                        onClick={() => {
                          const target = existingAccountConflict.existingProfile!;
                          resetCreateModal();
                          openEditModal(target);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit Existing Director Profile</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleConflictSwitchToLink}
                        className="px-3 py-1.5 rounded-lg border border-[#1b5e20] bg-white hover:bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold inline-flex items-center gap-1.5"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>
                          {existingAccountConflict.createdUid
                            ? 'Link Created User UID'
                            : 'Link Verified Firebase UID'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label htmlFor="create-dir-name" className="font-bold block mb-1">
                  Director Full Name *
                </label>
                <input
                  id="create-dir-name"
                  required
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (createModalError) setCreateModalError(null);
                  }}
                  placeholder="Enter director full name"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] focus:outline-none focus:border-[#1b5e20] focus:bg-white"
                />
              </div>

              <div>
                <label htmlFor="create-dir-email" className="font-bold block mb-1">
                  Director Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
                  <input
                    id="create-dir-email"
                    type="email"
                    autoComplete="off"
                    required
                    value={newEmail}
                    onChange={(e) => {
                      setNewEmail(e.target.value);
                      if (createModalError) setCreateModalError(null);
                      if (existingAccountConflict) setExistingAccountConflict(null);
                    }}
                    placeholder="name@company.com"
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] focus:outline-none focus:border-[#1b5e20] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="create-dir-password" className="font-bold block mb-1">
                  Initial Password *
                </label>
                <div className="relative">
                  <input
                    id="create-dir-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (createModalError) setCreateModalError(null);
                    }}
                    placeholder="Min 8 chars, letters + numbers"
                    className="w-full h-9 px-3 pr-9 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] focus:outline-none focus:border-[#1b5e20] focus:bg-white"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide initial password' : 'Show initial password'}
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-2.5 top-2 text-[#717a6d] hover:text-[#1b5e20]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="create-dir-confirm-password" className="font-bold block mb-1">
                  Confirm Password *
                </label>
                <div className="relative">
                  <input
                    id="create-dir-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (createModalError) setCreateModalError(null);
                    }}
                    placeholder="Re-enter initial password"
                    className="w-full h-9 px-3 pr-9 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] focus:outline-none focus:border-[#1b5e20] focus:bg-white"
                  />
                  <button
                    type="button"
                    aria-label={
                      showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                    }
                    onClick={() => setShowConfirmPassword((p) => !p)}
                    className="absolute right-2.5 top-2 text-[#717a6d] hover:text-[#1b5e20]"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-[11px]">
                <span
                  className={`font-semibold ${
                    newPassword.length >= 8 ? 'text-[#1b5e20]' : 'text-[#717a6d]'
                  }`}
                >
                  {newPassword.length >= 8 ? '✓' : '•'} At least 8 characters
                </span>
                <span
                  className={`font-semibold ${
                    /[A-Za-z]/.test(newPassword) && /\d/.test(newPassword)
                      ? 'text-[#1b5e20]'
                      : 'text-[#717a6d]'
                  }`}
                >
                  {/[A-Za-z]/.test(newPassword) && /\d/.test(newPassword) ? '✓' : '•'} Letters &amp;
                  numbers
                </span>
                <span
                  className={`font-semibold ${
                    confirmPassword.length > 0 && newPassword === confirmPassword
                      ? 'text-[#1b5e20]'
                      : 'text-[#717a6d]'
                  }`}
                >
                  {confirmPassword.length > 0 && newPassword === confirmPassword ? '✓' : '•'}{' '}
                  Passwords match
                </span>
              </div>

              <div>
                <label className="font-bold block mb-1">Account Status *</label>
                <div className="grid grid-cols-2 gap-2 h-9">
                  <button
                    type="button"
                    onClick={() => setNewActive(true)}
                    className={`rounded-lg border text-xs font-bold transition-colors ${
                      newActive
                        ? 'bg-[#1b5e20] border-[#1b5e20] text-white'
                        : 'bg-[#f5f7f5] border-[#e6ebe6] text-[#4a554a] hover:bg-[#e8f5e9]'
                    }`}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewActive(false)}
                    className={`rounded-lg border text-xs font-bold transition-colors ${
                      !newActive
                        ? 'bg-[#93000a] border-[#93000a] text-white'
                        : 'bg-[#f5f7f5] border-[#e6ebe6] text-[#4a554a] hover:bg-[#ffdad6]/40'
                    }`}
                  >
                    Inactive
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="create-dir-dept" className="font-bold block mb-1">
                    Department
                  </label>
                  <input
                    id="create-dir-dept"
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label htmlFor="create-dir-phone" className="font-bold block mb-1">
                    Phone Number
                  </label>
                  <input
                    id="create-dir-phone"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+94 77 ..."
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="flex items-center gap-2 font-bold cursor-pointer text-[#171c18]">
                  <input
                    type="checkbox"
                    checked={sendWelcomeReset}
                    onChange={(e) => setSendWelcomeReset(e.target.checked)}
                    className="accent-[#1b5e20] w-4 h-4"
                  />
                  <span>
                    Send Firebase password reset email after provisioning (allows the Director to set a personal password immediately)
                  </span>
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Director Permissions Matrix
              </h4>
              <PermissionMatrixEditor value={newPerms} onChange={setNewPerms} />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#e6ebe6]">
              <button
                type="button"
                onClick={resetCreateModal}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {creating ? 'Provisioning Account...' : 'Create Director Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Director Permissions Modal */}
      {editingDirector && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setEditingDirector(null)} />
          <form
            onSubmit={handleSaveEdit}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">
                  Edit Director Access &amp; Permissions
                </h3>
                <p className="text-xs text-[#4a554a]">{editingDirector.email}</p>
              </div>
              <button type="button" onClick={() => setEditingDirector(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            {editModalError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs font-semibold text-[#93000a] flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editModalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Display Name</label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Department</label>
                <input
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Phone</label>
                <input
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-[#171c18]">Account Status:</span>
              <div className="inline-flex rounded-lg border border-[#e6ebe6] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setEditActive(true)}
                  className={`px-3 py-1.5 text-xs font-bold ${
                    editActive
                      ? 'bg-[#1b5e20] text-white'
                      : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setEditActive(false)}
                  className={`px-3 py-1.5 text-xs font-bold ${
                    !editActive
                      ? 'bg-[#93000a] text-white'
                      : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#ffdad6]/40'
                  }`}
                >
                  Inactive
                </button>
              </div>
            </div>

            <PermissionMatrixEditor value={editPerms} onChange={setEditPerms} />

            <div className="flex justify-end gap-2 pt-2 border-t border-[#e6ebe6]">
              <button
                type="button"
                onClick={() => setEditingDirector(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {savingEdit ? 'Saving Changes...' : 'Save Permissions'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Link Existing Firebase Auth UID Modal */}
      {linkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setLinkOpen(false)} />
          <form
            onSubmit={handleLinkExisting}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                Link Existing Firebase Authentication User
              </h3>
              <button type="button" onClick={() => setLinkOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4a554a] leading-relaxed">
              For an existing Firebase Authentication account without a Director profile, verify the account&apos;s Firebase User UID from{' '}
              <strong>Firebase Console &rarr; Authentication &rarr; Users</strong> along with the matching email address below. Existing passwords are never modified or overwritten.
            </p>

            {linkModalError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs font-semibold text-[#93000a] flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{linkModalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Verified Firebase User UID *</label>
                <input
                  required
                  value={linkUid}
                  onChange={(e) => setLinkUid(e.target.value)}
                  placeholder="Paste user UID from Firebase Authentication"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Matching Email Address *</label>
                <input
                  type="email"
                  required
                  value={linkEmail}
                  onChange={(e) => setLinkEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Director Full Name *</label>
                <input
                  required
                  value={linkName}
                  onChange={(e) => setLinkName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Account Status</label>
                <div className="grid grid-cols-2 gap-2 h-9">
                  <button
                    type="button"
                    onClick={() => setLinkActive(true)}
                    className={`rounded-lg border text-xs font-bold ${
                      linkActive
                        ? 'bg-[#1b5e20] border-[#1b5e20] text-white'
                        : 'bg-[#f5f7f5] border-[#e6ebe6] text-[#4a554a]'
                    }`}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkActive(false)}
                    className={`rounded-lg border text-xs font-bold ${
                      !linkActive
                        ? 'bg-[#93000a] border-[#93000a] text-white'
                        : 'bg-[#f5f7f5] border-[#e6ebe6] text-[#4a554a]'
                    }`}
                  >
                    Inactive
                  </button>
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Department</label>
                <input
                  value={linkDept}
                  onChange={(e) => setLinkDept(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Phone</label>
                <input
                  value={linkPhone}
                  onChange={(e) => setLinkPhone(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
                Director Permissions Matrix
              </h4>
              <PermissionMatrixEditor value={linkPerms} onChange={setLinkPerms} />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#e6ebe6]">
              <button
                type="button"
                onClick={() => setLinkOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingLink}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase disabled:opacity-60"
              >
                {savingLink ? 'Linking...' : 'Assign Director Role'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
