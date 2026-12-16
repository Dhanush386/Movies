import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { PRICING_PLANS, QUOTA_LIMITS } from '@shared/events';

function LegalLayout({ title, subtitle, children }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#eef0f3] text-[#0b0c0e]">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1f2de6] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to CineSync
        </Link>

        <div className="mt-5 rounded-2xl border border-black/10 bg-white p-6 sm:p-10 shadow-card">
          <h1 className="text-3xl font-medium tracking-tight text-[#0b0c0e] sm:text-4xl">
            {title}
          </h1>
          <p className="mt-2 text-sm text-[#5d6470]">{subtitle}</p>
          <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#2c313a] sm:text-base">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalLayout
      title="Terms and Conditions"
      subtitle="Last updated: December 2026 • CineSync"
    >
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">1. Service Overview</h2>
        <p>
          CineSync provides peer-to-peer watch rooms where a host streams a locally selected video
          file over WebRTC to invited guests with synchronized playback, real-time chat, and optional
          two-way voice communication. CineSync does not host, store, or distribute video files.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">2. Account Usage and Quotas</h2>
        <p>
          Each standard account and device receives {QUOTA_LIMITS.FREE_MOVIES_PER_MONTH} free watch
          parties per calendar month. Additional watch passes can be purchased in INR via Razorpay
          ({PRICING_PLANS.map((p) => `${p.name} at ₹${p.priceInr}`).join(', ')}).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">3. Acceptable Content</h2>
        <p>
          Hosts are solely responsible for ensuring they hold the right to screen any locally
          selected media file inside their private watch room. Automated abuse, scraping, or
          quota-bypass attempts may result in account suspension.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">4. Contact</h2>
        <p>
          For account or billing support, visit our{' '}
          <Link to="/contact" className="font-medium text-[#1f2de6] underline">
            Contact Us
          </Link>{' '}
          page.
        </p>
      </section>
    </LegalLayout>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout
      title="Privacy Policy"
      subtitle="Last updated: December 2026 • CineSync"
    >
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">1. Local Media Privacy</h2>
        <p>
          Selected movie files stay on the host&apos;s computer and stream peer-to-peer over
          encrypted WebRTC connections (DTLS/SRTP). CineSync never uploads or saves your movie
          files on backend servers or cloud storage.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">2. Account and Usage Data</h2>
        <p>
          When you sign in via Supabase Authentication, we store your email address, monthly
          watch-room count, and a hashed device identifier solely to enforce the{' '}
          {QUOTA_LIMITS.FREE_MOVIES_PER_MONTH} free movies/month fair-use limit and credit paid
          passes.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">3. Payments</h2>
        <p>
          All INR payments are processed securely by Razorpay. CineSync does not store card
          numbers, UPI PINs, or netbanking passwords—only Razorpay order and payment verification IDs.
        </p>
      </section>
    </LegalLayout>
  );
}

export function RefundPage() {
  return (
    <LegalLayout
      title="Refund and Cancellation Policy"
      subtitle="Last updated: December 2026 • CineSync"
    >
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">1. Digital Movie Passes</h2>
        <p>
          CineSync extra movie passes ({PRICING_PLANS.map((p) => `₹${p.priceInr}`).join(', ')}) are
          digital usage credits applied to your account immediately after payment verification.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">2. Failed or Duplicate Charges</h2>
        <p>
          If an amount is debited from your bank/UPI account due to a network interruption without
          crediting passes, or if you were billed twice for the same pass, a full refund is
          processed automatically or upon request within 5–7 working days to your original payment
          method.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-[#0b0c0e]">3. Requesting Support</h2>
        <p>
          Include your registered email address and Razorpay payment ID when reaching out via{' '}
          <Link to="/contact" className="font-medium text-[#1f2de6] underline">
            Contact Us
          </Link>
          .
        </p>
      </section>
    </LegalLayout>
  );
}

export function ContactPage() {
  return (
    <LegalLayout
      title="Contact Us"
      subtitle="Support for CineSync Watch Rooms, Accounts, and Razorpay Passes"
    >
      <div className="rounded-xl border border-black/10 bg-[#eef0f3] p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-[#0b0c0e]">Customer &amp; Billing Support</p>
          <p className="text-sm text-[#5d6470]">
            Response time: within 24 hours on business days
          </p>
        </div>
        <a
          href="mailto:dhanush74244@gmail.com?subject=CineSync%20Support"
          className="btn-primary !py-2.5 text-sm"
        >
          <Mail className="h-4 w-4" />
          Email dhanush74244@gmail.com
        </a>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-black/10 bg-white p-5">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1f2de6]" />
        <div className="text-sm text-[#5d6470]">
          <p className="font-semibold text-[#0b0c0e]">Operated by CineSync (Dhanush V)</p>
          <p className="mt-1">Chennai, Tamil Nadu, India</p>
        </div>
      </div>
    </LegalLayout>
  );
}
