"""Deterministic rules: vague words, known features, missing-decision checks."""
import re

# word regex -> (why, question, priority)
VAGUE = {
    r"modern": ("'Modern' has no single meaning.", "What does 'modern' look like? Share 2-3 example sites.", "Medium"),
    r"simple": ("'Simple' can mean few pages or minimal design.", "What does 'simple' mean here: pages, features or visuals?", "Low"),
    r"attractive|beautiful|nice|clean|professional|premium|creative|stylish|fresh|pop|trendy|sleek|minimal|elegant|catchy|engaging|eye-catching": (
        "Visual taste is subjective.", "Which colours, style or reference sites do you like?", "Medium"),
    r"asap|urgent(?:ly)?|quickly|soon|jaldi(?: se)?|jald se jald|turant|foran|right away|immediately|before (?:diwali|christmas|eid|holi|new year|summer|winter|the festival)|end of (?:the )?(?:week|month|year)|sometime": (
        "No exact deadline is given.", "What is the exact delivery date?", "High"),
    r"user[- ]friendly|easy to use|intuitive|seamless|fast|quick to load|cheap|affordable|scalable|robust|secure": (
        "This is a quality with no measurable target.", "How would you measure this?", "Low"),
}

# regex -> label (explicit features that become confirmed)
FEATURES = [
    (r"mobile[- ]friendly|responsive|works? on (?:mobile|phones?)", "Mobile-friendly / responsive layout"),
    (r"contact form", "Contact form"),
    (r"(?:online store|e-?commerce|shopping cart|sell(?:ing)? online)", "Online store / e-commerce"),
    (r"payments?|checkout", "Online payments"),
    (r"log-?in|sign[- ]?up|user accounts?", "User login / accounts"),
    (r"admin (?:panel|dashboard)", "Admin panel"),
    (r"\bseo\b", "SEO setup"),
    (r"blog", "Blog"),
    (r"chat ?bot", "Chatbot"),
    (r"(?:i|we) (?:will|can|shall) (?:provide|supply|send) [^.,;]*", "Client provides content / assets"),
    (r"\blogo\b", "Logo involved"),
]

PAGE_WORDS = ("home|about(?: us)?|contact|services?|pricing|blog|gallery|portfolio|shop|faq|"
              "menu|testimonials|products?|team")
PAGES_RE = re.compile(r"(?:\b(?:%s)\b(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*)?)+\s+pages?" % PAGE_WORDS, re.I)

# (topic, label, mentioned-regex, question, priority, why)
MISSING = [
    ("deadline", "Exact deadline", r"deadline|by\s+\w+\s+\d|before\s+\w+|by\s+(?:end|the end)|launch\s+(?:on|by|before)|\d+\s*(?:days?|weeks?|months?)|tomorrow|next week|"
     r"\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|asap|urgent|quickly|soon|jaldi|jald se jald|turant|foran",
     "What is the exact delivery date?", "High", "Without a date the schedule cannot be planned."),
    ("budget", "Budget", r"budget|\$|rs\.?\s*\d|inr|usd|\u20b9|price|cost|\d+\s*(?:k|lakh)\b",
     "What is your budget range?", "High", "Budget decides scope and approach."),
    ("pages", "Pages and features", r"pages?|\bhome\b|\babout\b|features?",
     "Which pages and features do you need?", "High", "The number of pages drives effort."),
    ("content", "Content and images", r"content|text|copy|images?|photos?|videos?|\blogo\b",
     "Who will provide text, images and logo?", "Medium", "Unclear content ownership delays projects."),
    ("hosting", "Hosting and domain", r"host|domain|deploy|server|wordpress|shopify|wix",
     "Do you already have a domain and hosting?", "Medium", "Hosting affects cost and launch."),
    ("audience", "Target audience", r"customers?|audience|visitors|users?|clients?|students?|buyers?",
     "Who is the target audience?", "Low", "Audience shapes design and content."),
]


# ---------- project types ----------
TYPE_WEBSITE, TYPE_APP, TYPE_LOGO, TYPE_STORE, TYPE_GENERAL = (
    "website", "mobile app", "logo/branding", "e-commerce", "general")


def detect_type(text, ai_type=""):
    """Decide the project type from the client's words; fall back to the AI's guess."""
    t = text.lower()
    if re.search(r"online store|e-?commerce|shopping cart|sell(?:ing)? [^.]{0,30}online|shopify|woocommerce", t):
        return TYPE_STORE
    if re.search(r"\b(?:android|ios|iphone|ipad)\b|mobile app|\bapp\b", t) and not re.search(r"web ?app", t):
        return TYPE_APP
    if re.search(r"web ?site|web ?pages?|landing page|\bsite\b|web ?app", t):
        return TYPE_WEBSITE
    if re.search(r"\blogo\b|branding|brand identity", t):
        return TYPE_LOGO
    a = (ai_type or "").lower()
    if "app" in a:
        return TYPE_APP
    if "logo" in a or "brand" in a or "design" in a:
        return TYPE_LOGO
    if "store" in a or "commerce" in a:
        return TYPE_STORE
    if "web" in a:
        return TYPE_WEBSITE
    return TYPE_GENERAL


_DEADLINE = MISSING[0]
_BUDGET = MISSING[1]
_CONTENT = MISSING[3]
_AUDIENCE = MISSING[5]

MISSING_BY_TYPE = {
    TYPE_WEBSITE: MISSING,
    TYPE_APP: [
        _DEADLINE, _BUDGET,
        ("platform", "Platforms (iOS / Android)", r"android|\bios\b|iphone|ipad|cross[- ]platform|both platforms",
         "Which platforms must the app run on: Android, iOS or both?", "High", "Platform choice drives cost and tools."),
        ("login", "Login and user accounts", r"log-?in|sign[- ]?(?:up|in)|accounts?|authenticat|register",
         "Do users need to sign up or log in? If so, how?", "Medium", "Accounts add security and backend work."),
        ("content", "Content and design assets", r"content|text|copy|images?|photos?|videos?|\blogo\b|icons?|brand|design",
         "Who provides the logo, icons, text and images?", "Medium", "Unclear asset ownership delays projects."),
        ("publish", "App store publishing", r"play store|app store|google play|publish|store listing|release",
         "Who will publish the app to the Play Store / App Store?", "Medium", "Store accounts and review take time."),
        ("support", "Maintenance and support", r"maintenance|support|updates?|bug fix",
         "Is support after launch needed, and for how long?", "Low", "Post-launch support affects the quote."),
    ],
    TYPE_STORE: [
        _DEADLINE, _BUDGET,
        ("products", "Products and catalogue size", r"products?|items?|catalog|inventory|candles?|\d+\s+\w+s\b",
         "What will you sell and roughly how many products?", "High", "Catalogue size drives effort."),
        ("payments", "Payment methods", r"payments?|upi|cards?|cash on delivery|\bcod\b|paypal|razorpay|stripe|checkout",
         "Which payment methods should customers be able to use?", "High", "Payments need setup and fees."),
        ("shipping", "Shipping and delivery", r"shipping|delivery|deliver|courier|pickup",
         "How will orders be shipped and where do you deliver?", "Medium", "Shipping rules shape checkout."),
        _CONTENT,
        ("hosting", "Hosting and domain", r"host|domain|deploy|server|wordpress|shopify|wix|woocommerce",
         "Do you already have a domain, and a preferred store platform?", "Medium", "Platform affects cost and launch."),
    ],
    TYPE_LOGO: [
        _DEADLINE, _BUDGET,
        ("name", "Brand name and tagline", r"name|tagline|slogan|called",
         "What is the exact brand name and any tagline to include?", "High", "The text must be exact."),
        ("style", "Style and colours", r"colou?rs?|style|font|typeface|minimal|bold",
         "Which colours, style or example logos do you like?", "High", "Taste cannot be guessed."),
        ("formats", "File formats", r"png|svg|pdf|vector|formats?|ai file",
         "Which file formats do you need (PNG, SVG, PDF)?", "Medium", "Format affects delivery."),
        ("revisions", "Concepts and revisions", r"revisions?|concepts?|options?|drafts?|rounds?",
         "How many concepts and revision rounds are included?", "Medium", "Revision limits protect scope."),
        ("usage", "Where it will be used", r"print|social|signage|packag|website|merch|card",
         "Where will the logo be used (print, web, packaging)?", "Low", "Usage affects file setup."),
    ],
    TYPE_GENERAL: [
        _DEADLINE, _BUDGET,
        ("scope", "Scope and deliverables", r"deliverables?|scope|features?|pages?|screens?",
         "What exactly should be delivered?", "High", "Scope decides effort."),
        _CONTENT, _AUDIENCE,
    ],
}

# which words in an AI "missing" label mean the same topic as a rule topic
TOPIC_WORDS = {
    "deadline": r"deadline|date|timeline|launch|delivery|schedule|time ?frame",
    "budget": r"budget|cost|price|fund",
    "pages": r"pages?|features?|functionalit|scope",
    "content": r"content|copy|text|images?|assets?|photos?|material|media",
    "hosting": r"host|domain|platform|cms|deploy|server",
    "audience": r"audience|users?|customers?|target",
    "platform": r"platform|ios|android",
    "login": r"auth|login|log-in|account|sign",
    "publish": r"publish|store|release",
    "support": r"maintenance|support|updates?",
    "products": r"products?|catalog|inventory",
    "payments": r"payments?|checkout|gateway",
    "shipping": r"shipping|delivery|logistics",
    "name": r"brand name|tagline|slogan",
    "style": r"style|colou?rs?|font|look",
    "formats": r"formats?|files?",
    "revisions": r"revisions?|concepts?|rounds?",
    "usage": r"usage|used",
    "scope": r"scope|deliverables?",
}

EXTRA_FEATURES = [
    (r"push notifications?", "Push notifications"),
    (r"dark mode", "Dark mode"),
    (r"offline (?:mode|use|access)", "Offline mode"),
]


def find_vague(text):
    """Yield (start, end, matched, why, question, priority) for every vague term."""
    for pattern, (why, question, prio) in VAGUE.items():
        for m in re.finditer(r"\b(?:%s)\b" % pattern, text, re.I):
            yield m.start(), m.end(), m.group(0), why, question, prio


def find_features(text):
    """Yield (start, end, matched, label) for explicit features and page lists."""
    for m in PAGES_RE.finditer(text):
        names = re.sub(r"\s+pages?$", "", m.group(0), flags=re.I)
        yield m.start(), m.end(), m.group(0), "Pages: " + names
    for pattern, label in FEATURES + EXTRA_FEATURES:
        for m in re.finditer(pattern, text, re.I):
            yield m.start(), m.end(), m.group(0), label
            break
