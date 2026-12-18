import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Code2,
  CreditCard,
  FileCheck2,
  Gamepad2,
  Globe,
  HelpCircle,
  History,
  LayoutDashboard,
  Loader2,
  Lock,
  Megaphone,
  PackagePlus,
  RefreshCw,
  Scale,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/Navbar';
import {
  COUNTRY_CURRENCIES,
  PAYMENT_METHODS,
  getDeveloperRegistrationPricing,
  type PaymentMethodId,
} from '../../shared/paymentsCatalog';
import type { DevProductClass, UploadScanResult } from '../../server/services/developerStoreService';
import {
  APP_DOMAIN_CATEGORIES,
  STORE_ARTWORK,
  STORE_GAME_CATEGORIES,
} from '../store/marketplaceCatalog';
import {
  adminApproveAndPublishStoreSubmission,
  adminCreateAnnouncement,
  adminListAllApplications,
  adminListAllDeveloperPayments,
  adminListAllDeveloperProfiles,
  adminListAllStoreReports,
  adminListAllSubmissions,
  adminListAllSupportTickets,
  adminListStoreAuditLogs,
  adminRejectStoreSubmission,
  adminReplySupportTicket,
  adminResolveStoreReport,
  adminSetDeveloperProfileStatus,
  adminUpdateApplicationListing,
  adminVerifyPaymentAndActivateDeveloper,
  createSupportTicket,
  createUnifiedStoreSubmission,
  deterministicClientDevId,
  fetchMyDeveloperPayments,
  fetchMyPublishedApplications,
  fetchMySubmissions,
  fetchMySupportTickets,
  fetchStoreDeveloperProfile,
  recordDeveloperPaymentSubmission,
  saveDeveloperProfileDraft,
  type DeveloperPaymentRecord,
  type StoreApplicationRecord,
  type StoreAuditLogRecord,
  type StoreDeveloperProfile,
  type StoreReportRecord,
  type StoreSubmissionRecord,
  type StoreSupportTicket,
} from '../lib/developerStoreService';

interface DeveloperConsolePageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

type ConsoleTab =
  | 'overview'
  | 'upload_app'
  | 'upload_game'
  | 'releases'
  | 'settings_support'
  | 'admin';

export function DeveloperConsolePage({ onNavigate, onOpenAuth }: DeveloperConsolePageProps) {
  const { firebaseUser, userProfile, isAdmin, isVerified, getIdToken } = useAuth();
  const [activeTab, setActiveTab] = useState<ConsoleTab>('overview');
  const [loading, setLoading] = useState(false);

  // Developer account state
  const [devProfile, setDevProfile] = useState<StoreDeveloperProfile | null>(null);
  const [payments, setPayments] = useState<DeveloperPaymentRecord[]>([]);
  const [submissions, setSubmissions] = useState<StoreSubmissionRecord[]>([]);
  const [publishedApps, setPublishedApps] = useState<StoreApplicationRecord[]>([]);
  const [tickets, setTickets] = useState<StoreSupportTicket[]>([]);

  // Registration & One-Time Fee state
  const [countryCode, setCountryCode] = useState<string>(() => {
    try {
      return localStorage.getItem('m2m_country_code') || 'IN';
    } catch {
      return 'IN';
    }
  });
  const [studioName, setStudioName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [bio, setBio] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('stripe_card');
  const [checkoutState, setCheckoutState] = useState<{
    mode: string;
    upiUri: string | null;
    receiverHandle: string | null;
    message: string;
  } | null>(null);
  const [manualPaymentRef, setManualPaymentRef] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [regFeedback, setRegFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Unified Upload App / Game state
  const [updateTargetId, setUpdateTargetId] = useState<string>('');
  const [productClass, setProductClass] = useState<DevProductClass>('android');
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('ai_tools');
  const [version, setVersion] = useState('1.0.0');
  const [changelog, setChangelog] = useState('Initial verified public release.');
  const [ageRating, setAgeRating] = useState<'3+' | '7+' | '12+' | '16+' | '18+'>('7+');
  const [platformsCsv, setPlatformsCsv] = useState('android,web');
  const [compatibilityNote, setCompatibilityNote] = useState('Android 9+ / Modern Browsers');
  const [iconUrl, setIconUrl] = useState('');
  const [screenshotsCsv, setScreenshotsCsv] = useState('');
  const [packageUrl, setPackageUrl] = useState('');
  const [packageFileName, setPackageFileName] = useState('release-build.apk');
  const [packageSizeBytes, setPackageSizeBytes] = useState(4_200_000);
  const [contentSample, setContentSample] = useState('');
  const [ipOwnershipDeclared, setIpOwnershipDeclared] = useState(false);
  const [noRealMoneyDeclared, setNoRealMoneyDeclared] = useState(false);
  const [scanResult, setScanResult] = useState<UploadScanResult | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Settings & Support state
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] =
    useState<StoreSupportTicket['category']>('general');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketBusy, setTicketBusy] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);

  // Admin state
  const [adminProfiles, setAdminProfiles] = useState<StoreDeveloperProfile[]>([]);
  const [adminPayments, setAdminPayments] = useState<DeveloperPaymentRecord[]>([]);
  const [adminSubmissions, setAdminSubmissions] = useState<StoreSubmissionRecord[]>([]);
  const [adminApps, setAdminApps] = useState<StoreApplicationRecord[]>([]);
  const [adminReports, setAdminReports] = useState<StoreReportRecord[]>([]);
  const [adminTickets, setAdminTickets] = useState<StoreSupportTicket[]>([]);
  const [adminLogs, setAdminLogs] = useState<StoreAuditLogRecord[]>([]);
  const [adminBusyId, setAdminBusyId] = useState<string | null>(null);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  const pricing = useMemo(() => getDeveloperRegistrationPricing(countryCode), [countryCode]);
  const derivedDevId = useMemo(
    () => (firebaseUser ? deterministicClientDevId(firebaseUser.uid) : 'M2MDEV-GUEST'),
    [firebaseUser]
  );

  const isActivatedDeveloper = Boolean(
    devProfile && devProfile.registrationPaid && devProfile.status === 'verified'
  );

  const loadDeveloperWorkspace = useCallback(async () => {
    if (!firebaseUser || !isVerified) return;
    setLoading(true);
    try {
      const [prof, payList, subList, pubList, tktList] = await Promise.all([
        fetchStoreDeveloperProfile(firebaseUser.uid).catch(() => null),
        fetchMyDeveloperPayments(firebaseUser.uid).catch(() => []),
        fetchMySubmissions(firebaseUser.uid).catch(() => []),
        fetchMyPublishedApplications(firebaseUser.uid).catch(() => []),
        fetchMySupportTickets(firebaseUser.uid).catch(() => []),
      ]);
      setDevProfile(prof);
      setPayments(payList);
      setSubmissions(subList);
      setPublishedApps(pubList);
      setTickets(tktList);

      setStudioName(
        prof?.studioName ||
          userProfile?.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'My Studio'
      );
      setContactEmail(prof?.contactEmail || firebaseUser.email || '');
      setWebsiteUrl(prof?.websiteUrl || '');
      setBio(prof?.bio || '');
      if (prof?.countryCode) setCountryCode(prof.countryCode);
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, isVerified, userProfile]);

  const loadAdminWorkspace = useCallback(async () => {
    if (!isAdmin || !firebaseUser) return;
    try {
      const [profs, pays, subs, apps, reps, tkts, logs] = await Promise.all([
        adminListAllDeveloperProfiles().catch(() => []),
        adminListAllDeveloperPayments().catch(() => []),
        adminListAllSubmissions().catch(() => []),
        adminListAllApplications().catch(() => []),
        adminListAllStoreReports().catch(() => []),
        adminListAllSupportTickets().catch(() => []),
        adminListStoreAuditLogs().catch(() => []),
      ]);
      setAdminProfiles(profs);
      setAdminPayments(pays);
      setAdminSubmissions(subs);
      setAdminApps(apps);
      setAdminReports(reps);
      setAdminTickets(tkts);
      setAdminLogs(logs);
    } catch {
      // Errors handled gracefully per call
    }
  }, [isAdmin, firebaseUser]);

  useEffect(() => {
    void loadDeveloperWorkspace();
  }, [loadDeveloperWorkspace]);

  useEffect(() => {
    if (activeTab === 'admin' && isAdmin) {
      void loadAdminWorkspace();
    }
  }, [activeTab, isAdmin, loadAdminWorkspace]);

  // Handle Stripe Checkout return (?dev_checkout=success&session_id=...)
  useEffect(() => {
    if (!firebaseUser || !isVerified) return;
    const params = new URLSearchParams(window.location.search);
    const statusParam = params.get('dev_checkout');
    const sessionId = params.get('session_id');
    if (statusParam === 'canceled') {
      setRegFeedback({
        type: 'err',
        text: 'Stripe Checkout was canceled before payment completion. No fee was charged.',
      });
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }
    if (statusParam === 'success' && sessionId) {
      window.history.replaceState({}, '', window.location.pathname);
      void (async () => {
        setRegBusy(true);
        try {
          const token = await getIdToken();
          const res = await fetch('/api/dev-store/register/verify-payment', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              countryCode,
              paymentMethod: 'stripe_card',
              stripeSessionId: sessionId,
            }),
          });
          const data = (await res.json()) as {
            verified?: boolean;
            developerId?: string;
            receiptNumber?: string;
            currency?: string;
            amount?: number;
            countryCode?: string;
            paymentReference?: string;
            message?: string;
            error?: string;
          };
          if (!res.ok || !data.verified) {
            throw new Error(data.error || 'Server payment verification failed.');
          }
          await saveDeveloperProfileDraft({
            uid: firebaseUser.uid,
            developerId: data.developerId || derivedDevId,
            studioName: studioName || userProfile?.displayName || 'M2M Developer',
            contactEmail: firebaseUser.email || '',
            countryCode: data.countryCode || countryCode,
            websiteUrl,
            bio,
            isAdminCaller: isAdmin,
          });
          const payDocId = await recordDeveloperPaymentSubmission({
            uid: firebaseUser.uid,
            developerId: data.developerId || derivedDevId,
            email: firebaseUser.email || '',
            countryCode: data.countryCode || countryCode,
            currency: data.currency || pricing.currency,
            amount: data.amount || pricing.amount,
            paymentMethod: 'stripe_card',
            paymentReference: data.paymentReference || sessionId,
            receiptNumber: data.receiptNumber || `M2M-DEV-RCPT-${Date.now()}`,
            serverVerifiedStripe: true,
            isAdminCaller: isAdmin,
          });
          setRegFeedback({
            type: 'ok',
            text: `${data.message || 'Stripe registration verified.'} Receipt: ${data.receiptNumber} (${payDocId}).`,
          });
          await loadDeveloperWorkspace();
        } catch (err) {
          setRegFeedback({
            type: 'err',
            text: err instanceof Error ? err.message : 'Unable to verify Stripe payment session.',
          });
        } finally {
          setRegBusy(false);
        }
      })();
    }
  }, [
    firebaseUser,
    isVerified,
    getIdToken,
    countryCode,
    derivedDevId,
    studioName,
    userProfile,
    websiteUrl,
    bio,
    isAdmin,
    pricing,
    loadDeveloperWorkspace,
  ]);

  const handleStartRegistrationCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      onOpenAuth('signup');
      return;
    }
    if (studioName.trim().length < 2) {
      setRegFeedback({ type: 'err', text: 'Please enter a studio or developer name (2+ characters).' });
      return;
    }

    setRegBusy(true);
    setRegFeedback(null);
    setCheckoutState(null);
    try {
      await saveDeveloperProfileDraft({
        uid: firebaseUser.uid,
        developerId: derivedDevId,
        studioName: studioName.trim(),
        contactEmail: contactEmail.trim() || firebaseUser.email || '',
        countryCode,
        websiteUrl,
        bio,
        isAdminCaller: isAdmin,
      });

      const token = await getIdToken();
      const res = await fetch('/api/dev-store/register/create-checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          countryCode,
          paymentMethod,
          studioName: studioName.trim(),
        }),
      });
      const data = (await res.json()) as {
        mode?: string;
        checkoutUrl?: string | null;
        upiUri?: string | null;
        receiverHandle?: string | null;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not initiate registration checkout.');
      }
      if (data.mode === 'stripe_live' && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      setCheckoutState({
        mode: data.mode || 'awaiting_transfer',
        upiUri: data.upiUri || null,
        receiverHandle: data.receiverHandle || null,
        message: data.message || 'Submit your payment reference below.',
      });
      await loadDeveloperWorkspace();
    } catch (err) {
      setRegFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to start developer registration.',
      });
    } finally {
      setRegBusy(false);
    }
  };

  const handleSubmitTransferReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) return;
    if (manualPaymentRef.trim().length < 4) {
      setRegFeedback({ type: 'err', text: 'Enter your transaction / UTR reference (4–120 chars).' });
      return;
    }
    setRegBusy(true);
    setRegFeedback(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/dev-store/register/verify-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          countryCode,
          paymentMethod,
          paymentReference: manualPaymentRef.trim(),
        }),
      });
      const data = (await res.json()) as {
        developerId?: string;
        receiptNumber?: string;
        currency?: string;
        amount?: number;
        countryCode?: string;
        paymentReference?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to register payment reference.');
      }

      const paymentId = await recordDeveloperPaymentSubmission({
        uid: firebaseUser.uid,
        developerId: data.developerId || derivedDevId,
        email: firebaseUser.email || '',
        countryCode: data.countryCode || countryCode,
        currency: data.currency || pricing.currency,
        amount: data.amount || pricing.amount,
        paymentMethod,
        paymentReference: data.paymentReference || manualPaymentRef.trim(),
        receiptNumber: data.receiptNumber || `M2M-DEV-RCPT-${Date.now()}`,
        isAdminCaller: isAdmin,
      });

      if (isAdmin) {
        await adminVerifyPaymentAndActivateDeveloper({
          payment: {
            id: paymentId,
            uid: firebaseUser.uid,
            developerId: data.developerId || derivedDevId,
            email: firebaseUser.email || '',
            countryCode: data.countryCode || countryCode,
            currency: data.currency || pricing.currency,
            amount: data.amount || pricing.amount,
            paymentMethod,
            paymentReference: data.paymentReference || manualPaymentRef.trim(),
            receiptNumber: data.receiptNumber || `M2M-DEV-RCPT-${Date.now()}`,
            status: 'verified',
            verifiedByServer: true,
          },
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
        });
      }

      setManualPaymentRef('');
      setRegFeedback({
        type: 'ok',
        text: isAdmin
          ? `Admin verified & activated Developer ID ${data.developerId || derivedDevId}.`
          : `${data.message || 'Reference submitted.'} Receipt #${data.receiptNumber}.`,
      });
      await loadDeveloperWorkspace();
    } catch (err) {
      setRegFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to record payment reference.',
      });
    } finally {
      setRegBusy(false);
    }
  };

  const handleSelectPackageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPackageFileName(file.name);
    setPackageSizeBytes(file.size);
    setScanResult(null);
    try {
      const slice = file.slice(0, 64 * 1024);
      const text = await slice.text();
      setContentSample(text.slice(0, 60000));
    } catch {
      setContentSample('');
    }
  };

  const handleRunSecurityScan = async (currentKind: 'app' | 'game'): Promise<UploadScanResult | null> => {
    if (!firebaseUser) return null;
    setScanBusy(true);
    setUploadFeedback(null);
    try {
      const token = await getIdToken();
      const targetClass: DevProductClass = currentKind === 'game' ? 'game' : productClass;
      const res = await fetch('/api/dev-store/scan-upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          productClass: targetClass,
          fileName: packageFileName,
          sizeBytes: packageSizeBytes,
          title,
          description,
          packageUrl: packageUrl.trim() || undefined,
          contentSample: contentSample || undefined,
        }),
      });
      const data = (await res.json()) as UploadScanResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Security scan failed.');
      }
      setScanResult(data);
      return data;
    } catch (err) {
      setUploadFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Security scan unavailable.',
      });
      return null;
    } finally {
      setScanBusy(false);
    }
  };

  const handleSubmitProduct = async (e: React.FormEvent, currentKind: 'app' | 'game') => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      onOpenAuth('login');
      return;
    }
    if (!isActivatedDeveloper) {
      setUploadFeedback({
        type: 'err',
        text: 'Please complete the one-time Developer Registration fee (₹49 / $0.99) and verification first.',
      });
      return;
    }
    if (!ipOwnershipDeclared || !noRealMoneyDeclared) {
      setUploadFeedback({
        type: 'err',
        text: 'You must declare IP ownership and non-gambling compliance before submitting.',
      });
      return;
    }

    setSubmitBusy(true);
    setUploadFeedback(null);
    try {
      const result = scanResult || (await handleRunSecurityScan(currentKind));
      if (!result || result.scanStatus !== 'passed') {
        throw new Error(
          result?.summary || 'Upload blocked by automated security scan. Fix findings first.'
        );
      }

      const submissionId = await createUnifiedStoreSubmission({
        kind: currentKind,
        submissionType: updateTargetId ? 'update' : 'new',
        targetListingId: updateTargetId || undefined,
        developerId: devProfile?.developerId || derivedDevId,
        developerUid: firebaseUser.uid,
        developerName: devProfile?.studioName || studioName || 'M2M Developer',
        productClass: currentKind === 'game' ? 'game' : productClass,
        title,
        tagline,
        description,
        category,
        version,
        changelog,
        ageRating,
        platformsCsv,
        compatibilityNote,
        iconUrl: iconUrl.trim() || STORE_ARTWORK.appTile,
        screenshotsCsv: screenshotsCsv.trim() || undefined,
        packageUrl: packageUrl.trim() || undefined,
        packageFileName,
        packageSizeBytes,
        packageSha256: result.sha256,
        scanStatus: result.scanStatus,
        scanSummary: result.summary,
      });

      setUpdateTargetId('');
      setScanResult(null);
      setUploadFeedback({
        type: 'ok',
        text: `Submission ${submissionId} passed automated malware/hash scanning and is now queued for Admin policy review.`,
      });
      await loadDeveloperWorkspace();
    } catch (err) {
      setUploadFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit build for review.',
      });
    } finally {
      setSubmitBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) return;
    setSettingsMsg(null);
    try {
      await saveDeveloperProfileDraft({
        uid: firebaseUser.uid,
        developerId: devProfile?.developerId || derivedDevId,
        studioName,
        contactEmail,
        countryCode,
        websiteUrl,
        bio,
        isAdminCaller: isAdmin,
      });
      setSettingsMsg('Developer studio settings saved.');
      await loadDeveloperWorkspace();
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : 'Unable to update studio settings.');
    }
  };

  const handleSendTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) return;
    if (ticketSubject.trim().length < 3 || ticketMessage.trim().length < 10) {
      setSettingsMsg('Please include a subject and at least 10 characters in your ticket message.');
      return;
    }
    setTicketBusy(true);
    try {
      await createSupportTicket({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        subject: ticketSubject,
        category: ticketCategory,
        message: ticketMessage,
      });
      setTicketSubject('');
      setTicketMessage('');
      setSettingsMsg('Support ticket submitted to M2M Developer Relations.');
      await loadDeveloperWorkspace();
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : 'Unable to create support ticket.');
    } finally {
      setTicketBusy(false);
    }
  };

  const switchToUploadTab = (kind: 'app' | 'game', updateListing?: StoreApplicationRecord) => {
    setUploadFeedback(null);
    setScanResult(null);
    if (updateListing) {
      setUpdateTargetId(updateListing.id);
      setTitle(updateListing.title);
      setTagline(updateListing.tagline);
      setDescription(updateListing.description);
      setCategory(updateListing.category);
      setVersion('');
      setChangelog('Bug fixes, security hardening & performance improvements.');
      setAgeRating(updateListing.ageRating);
      setPlatformsCsv(updateListing.platformsCsv);
      setProductClass(updateListing.productClass);
      setIconUrl(updateListing.iconUrl);
      setPackageUrl(updateListing.packageUrl || '');
    } else {
      setUpdateTargetId('');
      setCategory(kind === 'game' ? '2d' : 'ai_tools');
      setProductClass(kind === 'game' ? 'game' : 'android');
      setPackageFileName(kind === 'game' ? 'game-webgl-bundle.zip' : 'release-build.apk');
      setPlatformsCsv(kind === 'game' ? 'web,android,windows' : 'android,web');
    }
    setActiveTab(kind === 'game' ? 'upload_game' : 'upload_app');
  };

  const kpiStats = useMemo(() => {
    const pubAppsCount = publishedApps.filter((a) => a.kind === 'app').length;
    const pubGamesCount = publishedApps.filter((a) => a.kind === 'game').length;
    const pendingCount = submissions.filter((s) => s.status === 'pending_review').length;
    const rejectedCount = submissions.filter((s) => s.status === 'rejected').length;
    const totalDownloads = publishedApps.reduce((acc, a) => acc + (a.downloadsCount || 0), 0);
    const rated = publishedApps.filter((a) => (a.ratingCount || 0) > 0);
    const avgRating =
      rated.length > 0
        ? rated.reduce((acc, a) => acc + (a.ratingAvg || 5), 0) / rated.length
        : 5.0;
    return {
      pubAppsCount,
      pubGamesCount,
      pendingCount,
      rejectedCount,
      totalDownloads,
      activeUsers: Math.round(totalDownloads * 0.45),
      avgRating: avgRating.toFixed(1),
    };
  }, [publishedApps, submissions]);

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-[#F6F8FC] dark:bg-[#101629] text-[#101629] dark:text-white overflow-hidden">
      {/* Left Console Workspace Sidebar (250px Desktop) */}
      <aside className="lg:w-[252px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] flex flex-col">
        <div className="p-4 border-b border-[#101629]/10 dark:border-white/10 space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl m2m-gradient-primary text-white flex items-center justify-center shrink-0">
              <Code2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-[#8055F7] dark:text-[#16C7DF]">
                m2mai.online
              </p>
              <h1 className="text-sm font-extrabold truncate">Developer Console</h1>
            </div>
          </div>
          {firebaseUser && (
            <div className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/8 dark:border-white/8 text-[11px]">
              <p className="font-mono font-bold text-[#101629] dark:text-white truncate">
                {devProfile?.developerId || derivedDevId}
              </p>
              <p className={isActivatedDeveloper ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                {isActivatedDeveloper
                  ? 'Verified Publisher (Paid)'
                  : 'One-Time Registration Pending'}
              </p>
            </div>
          )}
        </div>

        <nav className="p-2.5 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'overview', label: 'Overview & Registration', icon: LayoutDashboard },
              { id: 'upload_app', label: 'Publish App (APK/iOS/Web/PC)', icon: PackagePlus },
              { id: 'upload_game', label: 'Publish Game (2D/3D/HTML5)', icon: Gamepad2 },
              { id: 'releases', label: 'My Releases & Updates', icon: History },
              { id: 'settings_support', label: 'Settings & Support', icon: Settings },
              ...(isAdmin ? [{ id: 'admin' as const, label: 'Admin Store Console', icon: Shield }] : []),
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  item.id === 'upload_app'
                    ? switchToUploadTab('app')
                    : item.id === 'upload_game'
                      ? switchToUploadTab('game')
                      : setActiveTab(item.id as ConsoleTab)
                }
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'm2m-gradient-primary text-white shadow-sm'
                    : 'text-[#525E7A] dark:text-[#A4ADC2] hover:bg-[#E8ECF5]/70 dark:hover:bg-[#202B42]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto p-3 border-t border-[#101629]/10 dark:border-white/10 hidden lg:block space-y-2">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'store', initialTab: 'apps' })}
            className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629] text-xs font-bold flex items-center justify-center gap-1.5 hover:border-[#8055F7]"
          >
            <Store className="w-3.5 h-3.5 text-[#16C7DF]" />
            <span>Open Public M2M Store</span>
          </button>
        </div>
      </aside>

      {/* Main Console Viewport */}
      <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {!firebaseUser || !isVerified ? (
          <div className="max-w-2xl mx-auto rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-white dark:bg-[#172038] p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-3">
              <Lock className="w-6 h-6 text-[#8055F7] dark:text-[#16C7DF]" />
              <h2 className="text-xl font-bold">Sign in with a Verified Email to Register</h2>
            </div>
            <p className="text-sm text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
              The M2M Developer Console requires a verified M2M AI account to issue your unique Developer ID, verify the one-time registration fee (₹49 INR India · $0.99 USD International), and scan uploaded apps and games.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="min-h-[44px] px-5 py-2 rounded-xl m2m-gradient-primary text-white text-sm font-bold"
              >
                Create Verified Account
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="min-h-[44px] px-5 py-2 rounded-xl border border-[#101629]/15 dark:border-white/15 text-sm font-semibold"
              >
                Sign In
              </button>
            </div>
          </div>
        ) : loading && !devProfile && payments.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-[#525E7A] dark:text-[#A4ADC2]">
            <Loader2 className="w-4 h-4 animate-spin text-[#16C7DF]" />
            <span>Loading developer workspace...</span>
          </div>
        ) : (
          <>
            {/* OVERVIEW & REGISTRATION TAB */}
            {activeTab === 'overview' && (
              <div className="max-w-5xl space-y-6">
                {/* Banner */}
                <div className="relative overflow-hidden rounded-2xl border border-[#101629]/12 dark:border-white/12 bg-[#101629] text-white p-6">
                  <img
                    src={STORE_ARTWORK.devBanner}
                    alt="M2M Developer Console"
                    className="absolute inset-0 w-full h-full object-cover opacity-30"
                  />
                  <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-widest text-[#16C7DF]">
                        Lifetime Developer License · Zero Recurring Fee
                      </p>
                      <h2 className="mt-1 text-2xl font-extrabold">
                        {isActivatedDeveloper
                          ? `Welcome back, ${devProfile?.studioName}`
                          : 'Activate Your M2M Developer Account'}
                      </h2>
                      <p className="mt-1 text-xs sm:text-sm text-[#C7D0E4]">
                        India: ₹49 INR one-time · International: $0.99 USD one-time · Publish Android, iOS, Web, PC &amp; Games.
                      </p>
                    </div>
                    <div className="shrink-0 text-left md:text-right">
                      <p className="text-[11px] uppercase tracking-wider text-[#A4ADC2]">Your Fee in {pricing.country.countryName}</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums text-[#16C7DF]">
                        {pricing.formattedAmount} {pricing.currency}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Developer Dashboard KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {[
                    { label: 'Published Apps', val: kpiStats.pubAppsCount },
                    { label: 'Published Games', val: kpiStats.pubGamesCount },
                    { label: 'Pending Review', val: kpiStats.pendingCount },
                    { label: 'Rejected', val: kpiStats.rejectedCount },
                    { label: 'Total Downloads', val: kpiStats.totalDownloads },
                    { label: 'Avg Rating', val: `${kpiStats.avgRating}★` },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="p-4 rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038]"
                    >
                      <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">{kpi.label}</p>
                      <p className="mt-1 text-xl font-extrabold font-mono tabular-nums">{kpi.val}</p>
                    </div>
                  ))}
                </div>

                {/* Registration Payment Box (when not yet activated) */}
                {!isActivatedDeveloper && (
                  <section className="rounded-2xl border border-[#8055F7]/30 bg-white dark:bg-[#172038] p-5 sm:p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold">One-Time Developer Registration Checkout</h3>
                        <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                          Server-verified payment prevents duplicate charges and unlocks publishing for apps &amp; games.
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#8055F7] dark:text-[#16C7DF]">
                        {pricing.baseRuleLabel}
                      </span>
                    </div>

                    <form onSubmit={(e) => void handleStartRegistrationCheckout(e)} className="space-y-4">
                      <div className="grid sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold mb-1">Studio / Developer Name</label>
                          <input
                            type="text"
                            required
                            value={studioName}
                            onChange={(e) => setStudioName(e.target.value)}
                            placeholder="e.g. Nova Interactive Labs"
                            className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold mb-1">Country / Local Currency</label>
                          <select
                            value={countryCode}
                            onChange={(e) => setCountryCode(e.target.value)}
                            className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                          >
                            {COUNTRY_CURRENCIES.map((c) => {
                              const p = getDeveloperRegistrationPricing(c.countryCode);
                              return (
                                <option key={c.countryCode} value={c.countryCode}>
                                  {c.countryName} — {p.formattedAmount} {p.currency}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold mb-1">Payment Method</label>
                          <select
                            value={paymentMethod}
                            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodId)}
                            className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                          >
                            {PAYMENT_METHODS.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ({m.regionNote})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <p className="text-[11px] text-[#525E7A] dark:text-[#A4ADC2]">
                        {pricing.conversionNote} Developer ID: <span className="font-mono font-bold">{derivedDevId}</span>
                      </p>

                      <button
                        type="submit"
                        disabled={regBusy}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
                      >
                        {regBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                        <span>Pay One-Time {pricing.formattedAmount} {pricing.currency}</span>
                      </button>
                    </form>

                    {checkoutState && (
                      <form
                        onSubmit={(e) => void handleSubmitTransferReference(e)}
                        className="p-4 rounded-xl border border-[#16C7DF]/35 bg-[#16C7DF]/8 space-y-3"
                      >
                        <p className="text-xs font-semibold">{checkoutState.message}</p>
                        {checkoutState.receiverHandle && (
                          <p className="text-xs font-mono">
                            Receiver: <strong>{checkoutState.receiverHandle}</strong>
                          </p>
                        )}
                        {checkoutState.upiUri && (
                          <a
                            href={checkoutState.upiUri}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#101629] text-white text-xs font-bold"
                          >
                            <Smartphone className="w-3.5 h-3.5 text-[#16C7DF]" />
                            <span>Open UPI App to Pay ₹49</span>
                          </a>
                        )}
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            required
                            value={manualPaymentRef}
                            onChange={(e) => setManualPaymentRef(e.target.value)}
                            placeholder="Enter UTR / Transaction ID / PayPal Reference..."
                            className="flex-1 min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#101629]"
                          />
                          <button
                            type="submit"
                            disabled={regBusy}
                            className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold whitespace-nowrap"
                          >
                            Verify Transaction Reference
                          </button>
                        </div>
                      </form>
                    )}

                    {regFeedback && (
                      <div
                        className={`p-3 rounded-xl text-xs font-semibold ${
                          regFeedback.type === 'ok'
                            ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {regFeedback.text}
                      </div>
                    )}
                  </section>
                )}

                {/* Payment Receipts & Transaction History */}
                <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-3">
                  <h3 className="text-sm font-bold">Registration Payment Receipts &amp; History</h3>
                  {payments.length === 0 ? (
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                      No developer registration transactions recorded yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#101629]/10 dark:border-white/10 text-[#525E7A] dark:text-[#A4ADC2]">
                            <th className="py-2 pr-3">Receipt No.</th>
                            <th className="py-2 pr-3">Method</th>
                            <th className="py-2 pr-3">Amount</th>
                            <th className="py-2 pr-3">Reference</th>
                            <th className="py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#101629]/8 dark:divide-white/8 font-mono tabular-nums">
                          {payments.map((p) => (
                            <tr key={p.id}>
                              <td className="py-2.5 pr-3 font-bold">{p.receiptNumber}</td>
                              <td className="py-2.5 pr-3 font-sans">{p.paymentMethod}</td>
                              <td className="py-2.5 pr-3">
                                {p.amount} {p.currency}
                              </td>
                              <td className="py-2.5 pr-3 truncate max-w-[160px]">{p.paymentReference}</td>
                              <td className="py-2.5 font-sans font-semibold">
                                <span
                                  className={
                                    p.status === 'verified'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : p.status === 'rejected'
                                        ? 'text-rose-500'
                                        : 'text-amber-500'
                                  }
                                >
                                  {p.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* UPLOAD APP OR GAME WIZARD */}
            {(activeTab === 'upload_app' || activeTab === 'upload_game') && (
              <div className="max-w-4xl space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-extrabold">
                      {updateTargetId
                        ? `Submit Version Update (${updateTargetId})`
                        : activeTab === 'upload_game'
                          ? 'Publish Game to M2M Games Store'
                          : 'Publish App to M2M App Store'}
                    </h2>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                      Automated malware, extension, size &amp; anti-gambling scan runs before entering Admin approval review.
                    </p>
                  </div>
                  {updateTargetId && (
                    <button
                      type="button"
                      onClick={() => setUpdateTargetId('')}
                      className="text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline"
                    >
                      Cancel Update Mode
                    </button>
                  )}
                </div>

                {!isActivatedDeveloper && (
                  <div className="p-4 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center justify-between gap-3">
                    <span>
                      Publishing is unlocked after your one-time developer registration payment (₹49 / $0.99) is verified.
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('overview')}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white shrink-0"
                    >
                      Go to Registration
                    </button>
                  </div>
                )}

                <form
                  onSubmit={(e) =>
                    void handleSubmitProduct(e, activeTab === 'upload_game' ? 'game' : 'app')
                  }
                  className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 sm:p-6 space-y-5"
                >
                  <div className="grid sm:grid-cols-2 gap-4">
                    {activeTab === 'upload_app' && (
                      <div>
                        <label className="block text-xs font-semibold mb-1">Distribution Target</label>
                        <select
                          value={productClass}
                          onChange={(e) => {
                            const cls = e.target.value as DevProductClass;
                            setProductClass(cls);
                            if (cls === 'android') {
                              setPackageFileName('app-release.apk');
                              setPlatformsCsv('android');
                            } else if (cls === 'ios') {
                              setPackageFileName('app-ios-metadata.json');
                              setPlatformsCsv('ios');
                            } else if (cls === 'web') {
                              setPackageFileName('webapp-pwa-bundle.zip');
                              setPlatformsCsv('web,android,ios');
                            } else {
                              setPackageFileName('desktop-installer.exe');
                              setPlatformsCsv('windows,macos,linux');
                            }
                          }}
                          className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                        >
                          <option value="android">Android App (.apk / .aab / .zip)</option>
                          <option value="ios">iOS App (App Store / TestFlight / .ipa)</option>
                          <option value="web">Web App / PWA (HTML/CSS/JS/React .zip)</option>
                          <option value="pc">PC Software (Windows .exe/.msi, macOS .dmg, Linux .appimage/.deb)</option>
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold mb-1">Store Category</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      >
                        {(activeTab === 'upload_game'
                          ? STORE_GAME_CATEGORIES
                          : APP_DOMAIN_CATEGORIES
                        ).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">Title</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={activeTab === 'upload_game' ? 'e.g. Photon Racer 3D' : 'e.g. InvoiceFlow AI'}
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">Short Tagline</label>
                      <input
                        type="text"
                        required
                        minLength={4}
                        maxLength={200}
                        value={tagline}
                        onChange={(e) => setTagline(e.target.value)}
                        placeholder="One-line summary shown in M2M Store cards"
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">Version (e.g. 1.0.0)</label>
                      <input
                        type="text"
                        required
                        value={version}
                        onChange={(e) => setVersion(e.target.value)}
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">Age Rating</label>
                      <select
                        value={ageRating}
                        onChange={(e) => setAgeRating(e.target.value as '3+' | '7+' | '12+' | '16+' | '18+')}
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      >
                        <option value="3+">3+ (Everyone / Kids Safe)</option>
                        <option value="7+">7+ (Mild Fantasy)</option>
                        <option value="12+">12+ (Teen)</option>
                        <option value="16+">16+ (Mature Teen)</option>
                        <option value="18+">18+ (Adult Tools — Non-Gambling)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">Supported Platforms (comma separated)</label>
                      <input
                        type="text"
                        required
                        value={platformsCsv}
                        onChange={(e) => setPlatformsCsv(e.target.value)}
                        placeholder="android,ios,web,windows,macos,linux"
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">Compatibility / Engine Notes</label>
                      <input
                        type="text"
                        value={compatibilityNote}
                        onChange={(e) => setCompatibilityNote(e.target.value)}
                        placeholder="Android 10+, Three.js / Unity WebGL / Windows 11"
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">Full Description</label>
                    <textarea
                      rows={4}
                      required
                      minLength={10}
                      maxLength={4000}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe core features, offline support, controls, and user benefits..."
                      className="w-full p-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1">HTTPS Icon URL (optional)</label>
                      <input
                        type="url"
                        value={iconUrl}
                        onChange={(e) => setIconUrl(e.target.value)}
                        placeholder="https://cdn.example.com/icon.png"
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">HTTPS Package / WebGL / Store Distribution URL</label>
                      <input
                        type="url"
                        value={packageUrl}
                        onChange={(e) => setPackageUrl(e.target.value)}
                        placeholder="https://cdn.m2mai.online/builds/my-release.zip"
                        className="w-full min-h-[42px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Upload Build File for Hash &amp; Malware Scan</label>
                      <input
                        type="file"
                        onChange={(e) => void handleSelectPackageFile(e)}
                        className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#8055F7]/15 file:text-[#8055F7] dark:file:text-[#16C7DF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Release Package File Name</label>
                      <input
                        type="text"
                        required
                        value={packageFileName}
                        onChange={(e) => setPackageFileName(e.target.value)}
                        className="w-full min-h-[42px] px-3 text-xs font-mono rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">Release Changelog</label>
                    <input
                      type="text"
                      value={changelog}
                      onChange={(e) => setChangelog(e.target.value)}
                      className="w-full min-h-[40px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                  </div>

                  {/* Legal & IP Declarations */}
                  <div className="p-4 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] border border-[#101629]/10 dark:border-white/10 space-y-2.5 text-xs">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ipOwnershipDeclared}
                        onChange={(e) => setIpOwnershipDeclared(e.target.checked)}
                        className="mt-0.5 accent-[#8055F7]"
                      />
                      <span>
                        I verify that I hold 100% copyright &amp; intellectual property rights or signed distribution rights to this software, icon, screenshots, and source assets.
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={noRealMoneyDeclared}
                        onChange={(e) => setNoRealMoneyDeclared(e.target.checked)}
                        className="mt-0.5 accent-[#8055F7]"
                      />
                      <span>
                        I declare this product complies with Indian Gaming Laws &amp; M2M Policies: strictly NO real-money gambling, betting, wagering, cash prizes, or unsafe binaries.
                      </span>
                    </label>
                  </div>

                  {/* Scan Result Preview */}
                  {scanResult && (
                    <div
                      className={`p-4 rounded-xl border text-xs space-y-2 ${
                        scanResult.scanStatus === 'passed'
                          ? 'border-emerald-500/35 bg-emerald-500/10'
                          : 'border-rose-500/35 bg-rose-500/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span className="inline-flex items-center gap-1.5">
                          <FileCheck2 className="w-4 h-4" />
                          Security Scan: {scanResult.scanStatus.toUpperCase()}
                        </span>
                        <span className="font-mono text-[11px]">{scanResult.extension}</span>
                      </div>
                      <p>{scanResult.summary}</p>
                      <p className="font-mono text-[11px] break-all opacity-80">
                        SHA-256: {scanResult.sha256}
                      </p>
                      {scanResult.findings.length > 0 && (
                        <ul className="list-disc pl-4 space-y-0.5 text-rose-500 font-semibold">
                          {scanResult.findings.map((f, idx) => (
                            <li key={idx}>{f}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {uploadFeedback && (
                    <div
                      className={`p-3 rounded-xl text-xs font-semibold ${
                        uploadFeedback.type === 'ok'
                          ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {uploadFeedback.text}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={scanBusy}
                      onClick={() =>
                        void handleRunSecurityScan(activeTab === 'upload_game' ? 'game' : 'app')
                      }
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#16C7DF]/45 bg-[#16C7DF]/10 text-[#0B8294] dark:text-[#7CE8F7] text-xs font-bold inline-flex items-center gap-2"
                    >
                      {scanBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                      <span>Run Automated Security Scan</span>
                    </button>

                    <button
                      type="submit"
                      disabled={submitBusy || !isActivatedDeveloper}
                      className="min-h-[44px] px-5 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
                    >
                      {submitBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                      <span>Submit for Admin Policy Review</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* MY RELEASES, VERSIONS & UPLOAD HISTORY */}
            {activeTab === 'releases' && (
              <div className="max-w-5xl space-y-6">
                <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold">Live Published Releases &amp; Update Manager</h2>
                    <button
                      type="button"
                      onClick={() => void loadDeveloperWorkspace()}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                  </div>
                  {publishedApps.length === 0 ? (
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                      Once an Admin approves your submission, it appears here with update management &amp; install analytics.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {publishedApps.map((app) => (
                        <div
                          key={app.id}
                          className="p-4 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm truncate">{app.title}</span>
                              <span className="text-[11px] font-mono text-[#16C7DF]">v{app.version}</span>
                              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                {app.status}
                              </span>
                            </div>
                            <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                              {app.downloadsCount} downloads · {app.ratingAvg.toFixed(1)}★ ({app.ratingCount} reviews) · {app.platformsCsv}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => switchToUploadTab(app.kind, app)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#8055F7]/40 text-xs font-bold text-[#8055F7] dark:text-[#16C7DF] whitespace-nowrap shrink-0"
                          >
                            Submit New Update
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-4">
                  <h2 className="text-base font-bold">Submission &amp; Review History</h2>
                  {submissions.length === 0 ? (
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">No app or game submissions yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {submissions.map((sub) => (
                        <div
                          key={sub.id}
                          className="p-4 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] space-y-1.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-sm">
                              {sub.title} <span className="font-mono text-xs text-[#16C7DF]">v{sub.version}</span>
                            </span>
                            <span
                              className={`font-bold uppercase text-[11px] ${
                                sub.status === 'approved'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : sub.status === 'rejected'
                                    ? 'text-rose-500'
                                    : 'text-amber-500'
                              }`}
                            >
                              {sub.status.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-[#525E7A] dark:text-[#A4ADC2]">
                            {sub.kind.toUpperCase()} ({sub.submissionType}) · Scan: {sub.scanStatus} · File: {sub.packageFileName}
                          </p>
                          {sub.reviewerNotes && (
                            <p className="text-[#101629] dark:text-white font-medium">
                              Reviewer Note: {sub.reviewerNotes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* SETTINGS & SUPPORT */}
            {activeTab === 'settings_support' && (
              <div className="max-w-4xl grid lg:grid-cols-2 gap-6">
                <form
                  onSubmit={(e) => void handleSaveSettings(e)}
                  className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-4"
                >
                  <h2 className="text-base font-bold">Developer Account Settings</h2>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Developer ID</label>
                    <input
                      type="text"
                      disabled
                      value={devProfile?.developerId || derivedDevId}
                      className="w-full min-h-[40px] px-3 text-xs font-mono rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#E8ECF5] dark:bg-[#101629]/60 opacity-80"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Studio Name</label>
                    <input
                      type="text"
                      required
                      value={studioName}
                      onChange={(e) => setStudioName(e.target.value)}
                      className="w-full min-h-[40px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Public Contact Email</label>
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="w-full min-h-[40px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Website URL</label>
                    <input
                      type="url"
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      placeholder="https://m2mai.online"
                      className="w-full min-h-[40px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Studio Bio</label>
                    <textarea
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full p-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold"
                  >
                    Save Studio Profile
                  </button>
                </form>

                <div className="space-y-5">
                  <form
                    onSubmit={(e) => void handleSendTicket(e)}
                    className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-[#16C7DF]" />
                      <h2 className="text-base font-bold">Open Support Ticket</h2>
                    </div>
                    <select
                      value={ticketCategory}
                      onChange={(e) =>
                        setTicketCategory(e.target.value as StoreSupportTicket['category'])
                      }
                      className="w-full min-h-[40px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    >
                      <option value="payment_verification">Registration Payment Verification (₹49 / $0.99)</option>
                      <option value="submission_review">Submission Review Inquiry</option>
                      <option value="copyright_appeal">Copyright Counter-Notice Appeal</option>
                      <option value="technical">SDK / Sandbox Technical Help</option>
                      <option value="general">General Developer Support</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={ticketSubject}
                      onChange={(e) => setTicketSubject(e.target.value)}
                      placeholder="Ticket subject"
                      className="w-full min-h-[40px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                    <textarea
                      rows={3}
                      required
                      value={ticketMessage}
                      onChange={(e) => setTicketMessage(e.target.value)}
                      placeholder="Explain your question or include your payment receipt / submission ID..."
                      className="w-full p-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                    <button
                      type="submit"
                      disabled={ticketBusy}
                      className="min-h-[42px] px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold"
                    >
                      {ticketBusy ? 'Sending...' : 'Submit Ticket'}
                    </button>
                    {settingsMsg && (
                      <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        {settingsMsg}
                      </p>
                    )}
                  </form>

                  {tickets.length > 0 && (
                    <div className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-4 space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#525E7A] dark:text-[#A4ADC2]">
                        Your Support Tickets
                      </h3>
                      {tickets.map((t) => (
                        <div key={t.id} className="p-3 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] text-xs space-y-1">
                          <div className="flex justify-between font-bold">
                            <span>{t.subject}</span>
                            <span className="text-[#16C7DF]">{t.status}</span>
                          </div>
                          {t.adminReply && (
                            <p className="text-emerald-600 dark:text-emerald-400">Reply: {t.adminReply}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ADMIN STORE CONSOLE */}
            {activeTab === 'admin' && isAdmin && (
              <div className="max-w-6xl space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold flex items-center gap-2">
                      <Shield className="w-5 h-5 text-[#16C7DF]" />
                      <span>M2M Store &amp; Developer Admin Console</span>
                    </h2>
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">
                      Verify ₹49/$0.99 developer payments, approve or reject app/game builds, resolve copyright reports, and monitor audit logs.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadAdminWorkspace()}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#101629]/15 dark:border-white/15 bg-white dark:bg-[#172038] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh Queues</span>
                  </button>
                </div>

                {adminMsg && (
                  <div className="p-3 rounded-xl border border-[#16C7DF]/35 bg-[#16C7DF]/10 text-xs font-semibold text-[#0B8294] dark:text-[#7CE8F7]">
                    {adminMsg}
                  </div>
                )}

                {/* Pending Payments Queue */}
                <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-3">
                  <h3 className="text-sm font-bold">
                    Developer Registration Payments ({adminPayments.filter((p) => p.status !== 'verified').length} pending)
                  </h3>
                  {adminPayments.length === 0 ? (
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">No developer payment submissions yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {adminPayments.map((pay) => (
                        <div
                          key={pay.id}
                          className="p-3.5 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <p className="font-bold">
                              {pay.email} · {pay.developerId} ·{' '}
                              <span className="font-mono">{pay.amount} {pay.currency}</span>
                            </p>
                            <p className="text-[#525E7A] dark:text-[#A4ADC2] font-mono">
                              {pay.paymentMethod} · Ref: {pay.paymentReference} · Status: {pay.status}
                            </p>
                          </div>
                          {pay.status !== 'verified' && (
                            <button
                              type="button"
                              disabled={adminBusyId === pay.id}
                              onClick={() => {
                                setAdminBusyId(pay.id);
                                void adminVerifyPaymentAndActivateDeveloper({
                                  payment: pay,
                                  actorUid: firebaseUser.uid,
                                  actorEmail: firebaseUser.email || '',
                                })
                                  .then(() => {
                                    setAdminMsg(`Activated ${pay.developerId} and verified receipt ${pay.receiptNumber}.`);
                                    return loadAdminWorkspace();
                                  })
                                  .finally(() => setAdminBusyId(null));
                              }}
                              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
                            >
                              Verify &amp; Activate Developer
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* App & Game Submissions Review Queue */}
                <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-3">
                  <h3 className="text-sm font-bold">
                    App &amp; Game Submissions Queue ({adminSubmissions.filter((s) => s.status === 'pending_review').length} awaiting review)
                  </h3>
                  {adminSubmissions.length === 0 ? (
                    <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">No submissions in queue.</p>
                  ) : (
                    <div className="space-y-3">
                      {adminSubmissions.map((sub) => (
                        <div
                          key={sub.id}
                          className="p-4 rounded-xl border border-[#101629]/10 dark:border-white/10 bg-[#F6F8FC] dark:bg-[#101629] space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-sm">{sub.title}</span>
                              <span className="ml-2 font-mono text-[#16C7DF]">v{sub.version}</span>
                              <span className="ml-2 text-[#525E7A] dark:text-[#A4ADC2]">
                                ({sub.kind} · {sub.productClass} · {sub.developerName})
                              </span>
                            </div>
                            <span className="font-bold uppercase text-[11px]">{sub.status}</span>
                          </div>
                          <p className="text-[#525E7A] dark:text-[#A4ADC2]">{sub.scanSummary}</p>
                          {sub.status === 'pending_review' && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                type="button"
                                disabled={adminBusyId === sub.id}
                                onClick={() => {
                                  setAdminBusyId(sub.id);
                                  void adminApproveAndPublishStoreSubmission({
                                    submission: sub,
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email || '',
                                    isFeatured: false,
                                  })
                                    .then((id) => {
                                      setAdminMsg(`Published "${sub.title}" to M2M Store (${id}).`);
                                      return loadAdminWorkspace();
                                    })
                                    .finally(() => setAdminBusyId(null));
                                }}
                                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve &amp; Publish</span>
                              </button>
                              <button
                                type="button"
                                disabled={adminBusyId === sub.id}
                                onClick={() => {
                                  setAdminBusyId(sub.id);
                                  void adminApproveAndPublishStoreSubmission({
                                    submission: sub,
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email || '',
                                    isFeatured: true,
                                  })
                                    .then((id) => {
                                      setAdminMsg(`Published & Featured "${sub.title}" (${id}).`);
                                      return loadAdminWorkspace();
                                    })
                                    .finally(() => setAdminBusyId(null));
                                }}
                                className="px-3.5 py-1.5 rounded-lg bg-[#8055F7] text-white font-bold inline-flex items-center gap-1"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Approve + Feature</span>
                              </button>
                              <button
                                type="button"
                                disabled={adminBusyId === sub.id}
                                onClick={() => {
                                  setAdminBusyId(sub.id);
                                  void adminRejectStoreSubmission({
                                    submission: sub,
                                    notes: 'Rejected during policy/security review. Check manifest, IP ownership, or package integrity.',
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email || '',
                                  })
                                    .then(() => {
                                      setAdminMsg(`Rejected "${sub.title}".`);
                                      return loadAdminWorkspace();
                                    })
                                    .finally(() => setAdminBusyId(null));
                                }}
                                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Live Listings, Developers, Reports, Tickets, Announcements & Audit Logs */}
                <div className="grid lg:grid-cols-2 gap-6">
                  <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-3">
                    <h3 className="text-sm font-bold">Copyright &amp; Safety Reports ({adminReports.length})</h3>
                    {adminReports.length === 0 ? (
                      <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">No pending abuse or IP takedown reports.</p>
                    ) : (
                      adminReports.map((rep) => (
                        <div key={rep.id} className="p-3 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] text-xs space-y-1.5">
                          <div className="flex justify-between font-bold">
                            <span>{rep.listingTitle} ({rep.reason})</span>
                            <span className="text-rose-500">{rep.status}</span>
                          </div>
                          <p className="text-[#525E7A] dark:text-[#A4ADC2]">{rep.details}</p>
                          {rep.status !== 'resolved' && rep.status !== 'takedown_executed' && (
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void adminResolveStoreReport({
                                    reportId: rep.id,
                                    status: 'takedown_executed',
                                    resolutionNotes: 'Listing suspended / takedown executed per copyright or safety review.',
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email || '',
                                  }).then(() => loadAdminWorkspace())
                                }
                                className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold"
                              >
                                Execute Takedown
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void adminResolveStoreReport({
                                    reportId: rep.id,
                                    status: 'dismissed',
                                    resolutionNotes: 'Reviewed and cleared.',
                                    actorUid: firebaseUser.uid,
                                    actorEmail: firebaseUser.email || '',
                                  }).then(() => loadAdminWorkspace())
                                }
                                className="px-2.5 py-1 rounded bg-slate-600 text-white font-bold"
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </section>

                  <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-3">
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <Megaphone className="w-4 h-4 text-[#16C7DF]" />
                      <span>Publish Store Announcement</span>
                    </h3>
                    <input
                      type="text"
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="Announcement headline..."
                      className="w-full min-h-[38px] px-3 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                    <textarea
                      rows={2}
                      value={annBody}
                      onChange={(e) => setAnnBody(e.target.value)}
                      placeholder="Message visible across M2M App Store & Games Store..."
                      className="w-full p-2.5 text-xs rounded-xl border border-[#101629]/12 dark:border-white/12 bg-[#F6F8FC] dark:bg-[#101629]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!annTitle.trim() || !annBody.trim()) return;
                        void adminCreateAnnouncement({
                          title: annTitle,
                          body: annBody,
                          severity: 'release',
                          actorUid: firebaseUser.uid,
                          actorEmail: firebaseUser.email || '',
                        }).then(() => {
                          setAnnTitle('');
                          setAnnBody('');
                          setAdminMsg('Announcement published live across M2M Store.');
                          return loadAdminWorkspace();
                        });
                      }}
                      className="px-4 py-2 rounded-xl m2m-gradient-primary text-white text-xs font-bold"
                    >
                      Broadcast Announcement
                    </button>
                  </section>
                </div>

                {/* Published Apps Management & Developers List */}
                <div className="grid lg:grid-cols-2 gap-6">
                  <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-2.5">
                    <h3 className="text-sm font-bold">Published Community Listings ({adminApps.length})</h3>
                    {adminApps.slice(0, 12).map((app) => (
                      <div key={app.id} className="p-3 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold truncate">{app.title} (v{app.version})</p>
                          <p className="text-[#525E7A] dark:text-[#A4ADC2]">Status: {app.status} · Featured: {String(app.isFeatured)}</p>
                        </div>
                        <div className="flex gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void adminUpdateApplicationListing({
                                listingId: app.id,
                                isFeatured: !app.isFeatured,
                                actorUid: firebaseUser.uid,
                                actorEmail: firebaseUser.email || '',
                              }).then(() => loadAdminWorkspace())
                            }
                            className="px-2.5 py-1 rounded bg-[#8055F7]/15 text-[#8055F7] dark:text-[#16C7DF] font-bold"
                          >
                            {app.isFeatured ? 'Unfeature' : 'Feature'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void adminUpdateApplicationListing({
                                listingId: app.id,
                                status: app.status === 'approved' ? 'suspended' : 'approved',
                                actorUid: firebaseUser.uid,
                                actorEmail: firebaseUser.email || '',
                              }).then(() => loadAdminWorkspace())
                            }
                            className="px-2.5 py-1 rounded bg-rose-500/15 text-rose-500 font-bold"
                          >
                            {app.status === 'approved' ? 'Suspend' : 'Restore'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </section>

                  <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-2.5">
                    <h3 className="text-sm font-bold">Registered Developers ({adminProfiles.length}) &amp; Tickets ({adminTickets.length})</h3>
                    {adminProfiles.slice(0, 8).map((prof) => (
                      <div key={prof.uid} className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold truncate">{prof.studioName} ({prof.developerId})</p>
                          <p className="text-[#525E7A] dark:text-[#A4ADC2]">Status: {prof.status} · Paid: {String(prof.registrationPaid)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void adminSetDeveloperProfileStatus({
                              uid: prof.uid,
                              status: prof.status === 'suspended' ? 'verified' : 'suspended',
                              actorUid: firebaseUser.uid,
                              actorEmail: firebaseUser.email || '',
                            }).then(() => loadAdminWorkspace())
                          }
                          className="px-2.5 py-1 rounded bg-slate-700 text-white font-bold shrink-0"
                        >
                          {prof.status === 'suspended' ? 'Re-Verify' : 'Suspend'}
                        </button>
                      </div>
                    ))}
                    {adminTickets.slice(0, 6).map((t) => (
                      <div key={t.id} className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-[#101629] text-xs space-y-1">
                        <div className="flex justify-between font-bold">
                          <span>Ticket: {t.subject}</span>
                          <span>{t.status}</span>
                        </div>
                        {t.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() =>
                              void adminReplySupportTicket({
                                ticketId: t.id,
                                status: 'resolved',
                                adminReply: 'Reviewed by M2M Developer Relations and resolved.',
                                actorUid: firebaseUser.uid,
                                actorEmail: firebaseUser.email || '',
                              }).then(() => loadAdminWorkspace())
                            }
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold"
                          >
                            Mark Resolved
                          </button>
                        )}
                      </div>
                    ))}
                  </section>
                </div>

                {/* Audit Logs */}
                <section className="rounded-2xl border border-[#101629]/10 dark:border-white/10 bg-white dark:bg-[#172038] p-5 space-y-2.5">
                  <h3 className="text-sm font-bold">Immutable Store Audit Logs ({adminLogs.length})</h3>
                  <div className="max-h-56 overflow-y-auto space-y-1.5 font-mono text-[11px]">
                    {adminLogs.map((log) => (
                      <div key={log.id} className="p-2 rounded-lg bg-[#F6F8FC] dark:bg-[#101629] flex items-center justify-between gap-2">
                        <span className="truncate">
                          <strong className="text-[#16C7DF]">{log.action}</strong> · {log.summary}
                        </span>
                        <span className="text-[#525E7A] dark:text-[#A4ADC2] shrink-0">{log.actorEmail}</span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
