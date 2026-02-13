## ADDED Requirements

### Requirement: Terms of Service page
The site SHALL serve a Terms of Service page at the `/terms` route containing the legal terms governing use of the "This Is All You Need" extension and website.

#### Scenario: Terms page renders with complete content
- **WHEN** a visitor navigates to `/terms`
- **THEN** the page SHALL display a "Terms of Service" heading
- **THEN** the content SHALL include sections for: Acceptance of Terms, Description of Service, User Responsibilities, Intellectual Property, Limitation of Liability, Termination, Governing Law, and Contact Information
- **THEN** the company name "This Is All You Need LLC" SHALL appear as the service provider

#### Scenario: Terms page includes effective date
- **WHEN** the Terms of Service page renders
- **THEN** an "Effective Date" or "Last Updated" date SHALL be displayed near the top of the page

#### Scenario: Terms page uses shared layout
- **WHEN** a visitor navigates to `/terms`
- **THEN** the page SHALL render within the shared layout with header and footer visible

### Requirement: Privacy Policy page
The site SHALL serve a Privacy Policy page at the `/privacy` route describing how "This Is All You Need LLC" collects, uses, and protects user data.

#### Scenario: Privacy page renders with complete content
- **WHEN** a visitor navigates to `/privacy`
- **THEN** the page SHALL display a "Privacy Policy" heading
- **THEN** the content SHALL include sections for: Information We Collect, How We Use Your Information, Data Storage and Security, Third-Party Services (LLM API providers), Your Rights, Data Retention, Children's Privacy, Changes to This Policy, and Contact Information

#### Scenario: Privacy page discloses browsing data collection
- **WHEN** a visitor reads the "Information We Collect" section
- **THEN** the policy SHALL disclose that the extension collects browsing signals (dwell time, scroll depth, click patterns) on user-whitelisted domains only
- **THEN** the policy SHALL state that data is stored locally in the browser via `chrome.storage` and IndexedDB
- **THEN** the policy SHALL state that browsing data is NOT transmitted to company servers

#### Scenario: Privacy page discloses LLM API data flow
- **WHEN** a visitor reads the "Third-Party Services" section
- **THEN** the policy SHALL disclose that page content and user queries are sent to the user-configured LLM API endpoint for processing
- **THEN** the policy SHALL state that users provide their own API keys and choose their own LLM provider
- **THEN** the policy SHALL recommend that users review their chosen LLM provider's privacy policy

#### Scenario: Privacy page includes effective date
- **WHEN** the Privacy Policy page renders
- **THEN** an "Effective Date" or "Last Updated" date SHALL be displayed near the top of the page

#### Scenario: Privacy page uses shared layout
- **WHEN** a visitor navigates to `/privacy`
- **THEN** the page SHALL render within the shared layout with header and footer visible

### Requirement: FAQ page
The site SHALL serve a Frequently Asked Questions page at the `/faq` route answering common questions about the extension.

#### Scenario: FAQ page renders with questions and answers
- **WHEN** a visitor navigates to `/faq`
- **THEN** the page SHALL display a "Frequently Asked Questions" heading
- **THEN** at least 8 Q&A pairs SHALL be displayed covering: What is This Is All You Need, How does it work, Is my data private, What LLM providers are supported, Is it free, How do I configure features, What browsers are supported, and How do I uninstall

#### Scenario: FAQ answers are expandable
- **WHEN** a visitor clicks on a question
- **THEN** the answer SHALL expand or toggle visible below the question
- **WHEN** a visitor clicks on an already-expanded question
- **THEN** the answer SHALL collapse

#### Scenario: FAQ page includes a CTA to install
- **WHEN** a visitor scrolls to the bottom of the FAQ page
- **THEN** a CTA section SHALL be displayed encouraging installation with a link to the Chrome Web Store

#### Scenario: FAQ page uses shared layout
- **WHEN** a visitor navigates to `/faq`
- **THEN** the page SHALL render within the shared layout with header and footer visible

### Requirement: Legal pages typography and readability
All legal and FAQ pages SHALL use a readable, content-focused layout optimized for long-form text.

#### Scenario: Content width is constrained for readability
- **WHEN** a legal page (Terms, Privacy) or FAQ page renders
- **THEN** the content area SHALL have a maximum width of 768px centered on the page
- **THEN** body text SHALL use a font size of at least 16px with a line height of at least 1.6

#### Scenario: Section headings provide clear structure
- **WHEN** a legal page renders
- **THEN** each major section SHALL have a visible heading (h2 or h3) that is distinguishable from body text
- **THEN** the heading hierarchy SHALL follow semantic HTML order (h1 for page title, h2 for sections, h3 for subsections)
