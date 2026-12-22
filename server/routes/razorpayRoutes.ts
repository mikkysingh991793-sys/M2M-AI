import express from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  cancelRazorpaySubscription,
  createRazorpayCreditOrder,
  createRazorpaySubscription,
  getAdminRevenueAndQuotaAnalytics,
  getBillingHistoryForUser,
  getRazorpayPublicConfig,
  refundRazorpayPaymentAsAdmin,
  verifyRazorpayCheckoutSignature,
} from '../services/razorpayService.ts';

const ADMIN_EMAIL = 'mikkysingh991793@gmail.com';

function errStatus(err: unknown): number {
  const code = Number((err as { statusCode?: number })?.statusCode ?? 0);
  return Number.isInteger(code) && code >= 400 && code < 600 ? code : 500;
}

export function createRazorpayRouter() {
  const router = express.Router();

  const paymentLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    prefix: 'razorpay_pay',
  });

  // Public gateway status & catalog (never exposes secrets)
  router.get('/config', (_req, res) => {
    res.json(getRazorpayPublicConfig());
  });

  // Create one-time order for AI Credit Packs
  router.post('/create-order', requireAuth, paymentLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const packId = typeof req.body?.packId === 'string' ? req.body.packId.trim() : '';
      if (!packId) {
        res.status(400).json({ error: 'packId is required.' });
        return;
      }
      const order = await createRazorpayCreditOrder({
        uid: req.user!.uid,
        email: req.user!.email,
        packId,
      });
      res.json(order);
    } catch (err) {
      res.status(errStatus(err)).json({
        error: err instanceof Error ? err.message : 'Unable to create Razorpay order.',
      });
    }
  });

  // Create monthly or yearly subscription
  router.post('/create-subscription', requireAuth, paymentLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const planId = req.body?.planId;
      const billingCycle = req.body?.billingCycle === 'annual' ? 'annual' : 'monthly';
      if (planId !== 'basic' && planId !== 'pro' && planId !== 'enterprise') {
        res.status(400).json({ error: 'Valid planId (basic, pro, or enterprise) is required.' });
        return;
      }
      const subscription = await createRazorpaySubscription({
        uid: req.user!.uid,
        email: req.user!.email,
        planId,
        billingCycle,
      });
      res.json(subscription);
    } catch (err) {
      res.status(errStatus(err)).json({
        error: err instanceof Error ? err.message : 'Unable to create Razorpay subscription.',
      });
    }
  });

  // Server-side cryptographic payment verification
  router.post('/verify', requireAuth, paymentLimiter, (req: AuthenticatedRequest, res) => {
    try {
      const paymentId = typeof req.body?.razorpay_payment_id === 'string' ? req.body.razorpay_payment_id.trim() : '';
      const orderId = typeof req.body?.razorpay_order_id === 'string' ? req.body.razorpay_order_id.trim() : undefined;
      const subscriptionId =
        typeof req.body?.razorpay_subscription_id === 'string' ? req.body.razorpay_subscription_id.trim() : undefined;
      const signature = typeof req.body?.razorpay_signature === 'string' ? req.body.razorpay_signature.trim() : '';

      const verified = verifyRazorpayCheckoutSignature({
        uid: req.user!.uid,
        email: req.user!.email,
        paymentId,
        orderId,
        subscriptionId,
        signature,
      });
      res.json(verified);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Payment verification failed.',
      });
    }
  });

  // Cancel active subscription owned by user (or admin)
  router.post('/cancel', requireAuth, paymentLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const subscriptionId = typeof req.body?.subscriptionId === 'string' ? req.body.subscriptionId.trim() : '';
      if (!subscriptionId) {
        res.status(400).json({ error: 'subscriptionId is required.' });
        return;
      }
      const result = await cancelRazorpaySubscription({
        uid: req.user!.uid,
        email: req.user!.email,
        subscriptionId,
      });
      res.json(result);
    } catch (err) {
      res.status(errStatus(err)).json({
        error: err instanceof Error ? err.message : 'Unable to cancel subscription.',
      });
    }
  });

  // Authenticated user's verified orders & GST invoices
  router.get('/billing-history', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(getBillingHistoryForUser(req.user!.uid));
  });

  // Admin-only refund workflow
  router.post('/refund', requireAuth, paymentLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : undefined;
      if (!paymentId) {
        res.status(400).json({ error: 'paymentId is required.' });
        return;
      }
      const result = await refundRazorpayPaymentAsAdmin({
        adminEmail: req.user!.email,
        paymentId,
        reason,
      });
      res.json(result);
    } catch (err) {
      res.status(errStatus(err)).json({
        error: err instanceof Error ? err.message : 'Unable to process refund.',
      });
    }
  });

  // Admin-only revenue & API quota analytics
  router.get('/admin-analytics', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.user!.email.toLowerCase() !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    res.json(getAdminRevenueAndQuotaAnalytics());
  });

  return router;
}
