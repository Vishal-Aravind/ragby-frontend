import Link from "next/link";

export const metadata = {
  title: "Terms of Service - Askzavo",
};

export default function TermsPage() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-2">Terms of Service</h1>
      <p className="text-sm text-muted-foreground mb-10">Last updated: November 30, 2026</p>

      <div className="prose prose-sm max-w-none space-y-8 text-gray-700">

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">1. About these terms</h2>
          <p>
            These Terms of Service ("Terms") govern your use of Askzavo ("we", "our", or "us"), the
            business-automation platform available at askzavo.com, including our dashboard, WhatsApp,
            Telegram and website chat integrations, shop, appointment and registration pages. By
            creating an account or using Askzavo, you agree to these Terms. If you use Askzavo on
            behalf of a business, you confirm you are authorised to accept these Terms for it.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">2. Your account</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li>You must give accurate information when signing up and keep it up to date.</li>
            <li>You are responsible for keeping your login details secure and for all activity under your account, including by team members you invite.</li>
            <li>Tell us promptly at support@askzavo.com if you believe your account has been accessed without permission.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">3. Acceptable use</h2>
          <p>You agree not to use Askzavo to:</p>
          <ul className="list-disc pl-6 space-y-1 mt-2">
            <li>send spam or messages to people who have not agreed to hear from you;</li>
            <li>break WhatsApp, Meta, Telegram, Google, Shopify or Razorpay policies, or any applicable law;</li>
            <li>sell illegal, counterfeit or prohibited goods or services;</li>
            <li>upload content you do not have the right to use, or that is harmful, misleading or abusive;</li>
            <li>try to access other businesses' data, disrupt the service, or get around usage limits.</li>
          </ul>
          <p className="mt-2">We may suspend or close accounts that break these rules.</p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">4. Your content and your customers</h2>
          <p>
            You keep ownership of the documents, products, messages and other content you add to
            Askzavo. You give us permission to store and process that content only to provide the
            service to you. You are responsible for your dealings with your own customers, including
            the goods and services you sell, prices, taxes, refunds, and obtaining any consent needed
            to message them.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">5. Third-party services</h2>
          <p>
            Askzavo connects to services run by others, such as WhatsApp (Meta), Telegram, Google
            Calendar, Shopify and Razorpay. Your use of those services is also governed by their own
            terms. Payments to you from your customers are processed by Razorpay into your own
            Razorpay account; Askzavo does not hold your customers' funds. We are not responsible for
            outages or changes in third-party services.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">6. AI-generated replies</h2>
          <p>
            The AI assistant answers from the information you provide. It can make mistakes, so
            review your content and the assistant's behaviour. You are responsible for the
            information your assistant gives your customers.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">7. Plans and payment</h2>
          <p>
            Some features need a paid plan, shown on our <Link href="/pricing" className="text-blue-600 underline">pricing page</Link>.
            Paid plans renew automatically until cancelled. You can cancel from your account; access
            continues until the end of the period already paid for. Fees are non-refundable except
            where required by law. We may change prices with advance notice.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">8. Availability and changes</h2>
          <p>
            We work to keep Askzavo running reliably but do not guarantee it will always be
            available or error-free. We may add, change or remove features over time.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">9. Ending your use</h2>
          <p>
            You may stop using Askzavo and delete your account at any time. We may suspend or end
            your access if you break these Terms. After an account is deleted, we delete its data as
            described in our <Link href="/privacy" className="text-blue-600 underline">Privacy Policy</Link>.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">10. Limitation of liability</h2>
          <p>
            Askzavo is provided "as is". To the extent permitted by law, we are not liable for
            indirect or consequential losses, such as lost profits or lost data, and our total
            liability for any claim is limited to the fees you paid us in the three months before
            the claim.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">11. Changes to these terms</h2>
          <p>
            We may update these Terms. We will tell you about significant changes by email or in the
            dashboard. Continuing to use Askzavo after a change means you accept the updated Terms.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">12. Governing law</h2>
          <p>These Terms are governed by the laws of India.</p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">13. Contact us</h2>
          <ul className="list-none mt-2 space-y-1">
            <li><strong>Email:</strong> support@askzavo.com</li>
            <li><strong>Website:</strong> https://askzavo.com</li>
          </ul>
        </section>

      </div>
    </div>
  );
}
