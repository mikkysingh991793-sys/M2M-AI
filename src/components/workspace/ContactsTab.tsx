import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  createContact,
  deleteContact,
  listContacts,
  type ContactRecord,
} from '../../lib/googleWorkspaceApi';
import type { WorkspaceConfirmRequest } from './WorkspaceConfirmModal';

interface ContactsTabProps {
  accessToken: string;
  onUnauthorized: () => void;
  requestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onComposeEmail: (recipientEmail: string) => void;
}

export function ContactsTab({
  accessToken,
  onUnauthorized,
  requestConfirm,
  onNotify,
  onComposeEmail,
}: ContactsTabProps) {
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const [givenName, setGivenName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');

  const loadContacts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listContacts(accessToken, query, onUnauthorized);
      setContacts(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load Google Contacts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [accessToken, query, onUnauthorized, onNotify]);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!givenName.trim()) return;
    const fullName = [givenName.trim(), familyName.trim()].filter(Boolean).join(' ');
    requestConfirm({
      title: 'Add New Google Contact',
      description: 'Save this person to your Google Contacts.',
      targetLabel: [fullName, email.trim(), phone.trim()].filter(Boolean).join(' · '),
      confirmLabel: 'Create Contact',
      onConfirm: async () => {
        await createContact(
          accessToken,
          { givenName, familyName, email, phone, organization, jobTitle },
          onUnauthorized
        );
        setGivenName('');
        setFamilyName('');
        setEmail('');
        setPhone('');
        setOrganization('');
        setJobTitle('');
        setShowAdd(false);
        onNotify(`Added "${fullName}" to Google Contacts.`);
        await loadContacts();
      },
    });
  };

  const handleDelete = (contact: ContactRecord) => {
    requestConfirm({
      title: 'Delete Google Contact',
      description: 'Permanently delete this contact from your Google Contacts.',
      targetLabel: contact.displayName,
      confirmLabel: 'Delete Contact',
      destructive: true,
      onConfirm: async () => {
        await deleteContact(accessToken, contact.resourceName, onUnauthorized);
        onNotify(`Deleted contact "${contact.displayName}".`);
        await loadContacts();
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadContacts();
              }}
              placeholder="Search contacts by name, email, or phone..."
              aria-label="Search contacts"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadContacts()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold self-start"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Add Contact</span>
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
        >
          <p className="text-xs font-bold text-slate-900 dark:text-white">New Contact</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              value={givenName}
              onChange={(e) => setGivenName(e.target.value)}
              placeholder="First name *"
              required
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <input
              type="text"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              placeholder="Last name"
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <input
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="Company / Organization"
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Job title"
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              Save Contact
            </button>
          </div>
        </form>
      )}

      {/* Contacts Directory */}
      {loading && contacts.length === 0 ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading Google Contacts...</span>
        </div>
      ) : contacts.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-500 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          No contacts matched your query.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {contacts.map((c) => (
            <div
              key={c.resourceName}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {c.photoUrl ? (
                      <img
                        src={c.photoUrl}
                        alt={c.displayName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        <Users className="w-4 h-4 text-slate-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {c.displayName}
                      </p>
                      {(c.jobTitle || c.organization) && (
                        <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                          <Building2 className="w-3 h-3 shrink-0" />
                          <span>
                            {[c.jobTitle, c.organization].filter(Boolean).join(' · ')}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(c)}
                    title="Delete contact"
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 pt-1">
                  {c.emails.map((em, idx) => (
                    <p key={`${c.resourceName}-em-${idx}-${em}`} className="flex items-center gap-1.5 truncate">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{em}</span>
                    </p>
                  ))}
                  {c.phones.map((ph, idx) => (
                    <p key={`${c.resourceName}-ph-${idx}-${ph}`} className="flex items-center gap-1.5 font-mono tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{ph}</span>
                    </p>
                  ))}
                  {c.address && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {c.address}
                    </p>
                  )}
                  {c.birthday && (
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      Birthday: {c.birthday}
                    </p>
                  )}
                </div>
              </div>

              {c.emails[0] && (
                <button
                  type="button"
                  onClick={() => onComposeEmail(c.emails[0])}
                  className="w-full py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-blue-700 dark:text-blue-400 flex items-center justify-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email via Gmail</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
