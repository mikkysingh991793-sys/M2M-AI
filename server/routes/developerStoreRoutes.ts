import express from 'express';
import {
  COUNTRY_CURRENCIES,
  DEVELOPER_REG_FEE_INR,
  DEVELOPER_REG_FEE_USD,
  VALID_PAYMENT_METHOD_IDS,
  getDeveloperRegistrationPricing,
  type PaymentMethodId,
} from '../../shared/paymentsCatalog.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  createDeveloperRegistrationCheckout,
  isValidSafeExternalUrl,
  scanDeveloperUpload,
  verifyDeveloperRegistrationPayment,
  type DevProductClass,
} from '../services/developerStoreService.ts';
import {
  getLiveStoreFeed,
  searchLiveOfficialStores,
} from '../services/liveStoreFeedService.ts';
import {
  isValidPlayPackageId,
  resolveOfficialStoreIcon,
} from '../services/storeIconService.ts';

export function createDeveloperStoreRouter(): express.Router {
  const router = express.Router();

  const regLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 15,
    prefix: 'dev_store_reg',
  });

  const scanLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 25,
    prefix: 'dev_store_scan',
  });

  const iconLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 600,
    prefix: 'dev_store_icon',
  });

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      registrationPricing: {
        indiaInr: DEVELOPER_REG_FEE_INR,
        internationalUsd: DEVELOPER_REG_FEE_USD,
        recurring: false,
      },
      supportedCountries: COUNTRY_CURRENCIES.map((c) => ({
        countryCode: c.countryCode,
        countryName: c.countryName,
        currency: c.currency,
        pricing: getDeveloperRegistrationPricing(c.countryCode),
      })),
    });
  });

  router.get('/pricing', (req, res) => {
    const countryCode = typeof req.query.country === 'string' ? req.query.country : 'IN';
    res.json(getDeveloperRegistrationPricing(countryCode));
  });

  router.post(
    '/register/create-checkout',
    requireAuth,
    regLimiter,
    async (req: AuthenticatedRequest, res) => {
      const body = (req.body || {}) as {
        countryCode?: unknown;
        paymentMethod?: unknown;
        studioName?: unknown;
      };
      const countryCode =
        typeof body.countryCode === 'string' && /^[A-Z]{2,10}$/i.test(body.countryCode.trim())
          ? body.countryCode.trim().toUpperCase()
          : 'IN';
      const rawMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim() : 'stripe_card';
      if (!VALID_PAYMENT_METHOD_IDS.includes(rawMethod as PaymentMethodId)) {
        res.status(400).json({ error: 'Unsupported payment method.' });
        return;
      }
      const studioName = typeof body.studioName === 'string' ? body.studioName.trim() : 'M2M Studio';
      if (studioName.length < 2 || studioName.length > 120) {
        res.status(400).json({ error: 'Developer / Studio name must be 2 to 120 characters.' });
        return;
      }

      const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
      try {
        const result = await createDeveloperRegistrationCheckout({
          uid: req.user!.uid,
          email: req.user!.email,
          studioName,
          countryCode,
          paymentMethod: rawMethod as PaymentMethodId,
          appUrl,
        });
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to start developer registration checkout.',
        });
      }
    }
  );

  router.post(
    '/register/verify-payment',
    requireAuth,
    regLimiter,
    async (req: AuthenticatedRequest, res) => {
      const body = (req.body || {}) as {
        countryCode?: unknown;
        paymentMethod?: unknown;
        stripeSessionId?: unknown;
        paymentReference?: unknown;
      };
      const countryCode =
        typeof body.countryCode === 'string' && /^[A-Z]{2,10}$/i.test(body.countryCode.trim())
          ? body.countryCode.trim().toUpperCase()
          : 'IN';
      const rawMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim() : 'stripe_card';
      if (!VALID_PAYMENT_METHOD_IDS.includes(rawMethod as PaymentMethodId)) {
        res.status(400).json({ error: 'Unsupported payment method.' });
        return;
      }

      try {
        const verification = await verifyDeveloperRegistrationPayment({
          uid: req.user!.uid,
          email: req.user!.email,
          paymentMethod: rawMethod as PaymentMethodId,
          countryCode,
          stripeSessionId: typeof body.stripeSessionId === 'string' ? body.stripeSessionId : undefined,
          paymentReference: typeof body.paymentReference === 'string' ? body.paymentReference : undefined,
        });
        res.json(verification);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to verify developer payment.',
        });
      }
    }
  );

  router.post('/scan-upload', requireAuth, scanLimiter, (req: AuthenticatedRequest, res) => {
    const body = (req.body || {}) as {
      productClass?: unknown;
      fileName?: unknown;
      sizeBytes?: unknown;
      title?: unknown;
      description?: unknown;
      packageUrl?: unknown;
      contentSample?: unknown;
    };

    const rawClass = typeof body.productClass === 'string' ? body.productClass.trim() : 'web';
    const allowedClasses: DevProductClass[] = ['android', 'ios', 'web', 'pc', 'game'];
    if (!allowedClasses.includes(rawClass as DevProductClass)) {
      res.status(400).json({ error: 'Invalid product class.' });
      return;
    }

    const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    if (!fileName) {
      res.status(400).json({ error: 'Package file name is required for security scanning.' });
      return;
    }

    const result = scanDeveloperUpload({
      productClass: rawClass as DevProductClass,
      fileName,
      sizeBytes: Number(body.sizeBytes) || 0,
      title: typeof body.title === 'string' ? body.title.slice(0, 120) : '',
      description: typeof body.description === 'string' ? body.description.slice(0, 4000) : '',
      packageUrl: typeof body.packageUrl === 'string' ? body.packageUrl.slice(0, 500) : undefined,
      contentSample: typeof body.contentSample === 'string' ? body.contentSample.slice(0, 80000) : undefined,
    });

    res.json(result);
  });

  router.post('/verify-download', scanLimiter, (req, res) => {
    const body = (req.body || {}) as { listingId?: unknown; targetUrl?: unknown };
    const listingId = typeof body.listingId === 'string' ? body.listingId.trim() : '';
    const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
    if (!listingId || !/^[a-zA-Z0-9_-]{1,128}$/.test(listingId)) {
      res.status(400).json({ error: 'Valid listingId is required.' });
      return;
    }
    if (targetUrl && !isValidSafeExternalUrl(targetUrl)) {
      res.status(400).json({ error: 'Blocked unsafe or private download URL.' });
      return;
    }
    res.json({
      ok: true,
      listingId,
      verifiedAt: new Date().toISOString(),
      cspProtected: true,
    });
  });

  router.get('/live-feed', scanLimiter, async (req, res) => {
    const rawKind = typeof req.query.kind === 'string' ? req.query.kind.trim().toLowerCase() : 'all';
    const kind = rawKind === 'app' || rawKind === 'game' ? rawKind : 'all';
    const country = typeof req.query.country === 'string' ? req.query.country.trim().toLowerCase() : 'in';
    const force = req.query.force === '1' || req.query.force === 'true';

    try {
      const feed = await getLiveStoreFeed({ kind, country, force });
      res.json(feed);
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to refresh live app store feed.',
      });
    }
  });

  router.get('/live-search', scanLimiter, async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rawKind = typeof req.query.kind === 'string' ? req.query.kind.trim().toLowerCase() : '';
    const kind = rawKind === 'app' || rawKind === 'game' ? rawKind : undefined;
    const country = typeof req.query.country === 'string' ? req.query.country.trim().toLowerCase() : 'in';

    if (query.length < 2) {
      res.json({ ok: true, query, country, items: [] });
      return;
    }

    try {
      const result = await searchLiveOfficialStores({ query, kind, country });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to search live official stores.',
      });
    }
  });

  router.get('/app-icon', iconLimiter, async (req, res) => {
    const pkg = typeof req.query.pkg === 'string' ? req.query.pkg.trim() : '';
    const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 100) : '';
    if (!isValidPlayPackageId(pkg)) {
      res.status(400).json({ error: 'Invalid package identifier.' });
      return;
    }

    const iconUrl = await resolveOfficialStoreIcon(pkg, title);
    if (!iconUrl) {
      res.status(404).end();
      return;
    }

    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.redirect(302, iconUrl);
  });

  router.get('/icons', iconLimiter, async (req, res) => {
    const rawPkgs = typeof req.query.pkgs === 'string' ? req.query.pkgs : '';
    const pkgs = Array.from(
      new Set(
        rawPkgs
          .split(',')
          .map((p) => p.trim())
          .filter((p) => isValidPlayPackageId(p))
      )
    ).slice(0, 40);

    const entries = await Promise.all(
      pkgs.map(async (pkg) => {
        const iconUrl = await resolveOfficialStoreIcon(pkg);
        return [pkg, iconUrl] as const;
      })
    );

    const icons: Record<string, string> = {};
    for (const [pkg, url] of entries) {
      if (url) icons[pkg] = url;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({ ok: true, icons });
  });

  return router;
}
