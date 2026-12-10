"""Deterministic rules: vague words, known features, missing-decision checks."""
import re

# word regex -> (why, question, priority)
VAGUE = {
    r"modern": ("'Modern' has no single meaning.", "What does 'modern' look like? Share 2-3 example sites.", "Medium"),
    r"simple": ("'Simple' can mean few pages or minimal design.", "What does 'simple' mean here: pages, features or visuals?", "Low"),
    r"attractive|beautiful|nice|clean|professional|premium|creative|stylish|fresh|pop|trendy|sleek|minimal|elegant|catchy|engaging|eye-catching": (
        "Visual taste is subjective.", "Which colours, style or reference sites do you like?", "Medium"),
    r"asap|urgent(?:ly)?|quickly|soon|right away|immediately|before (?:diwali|christmas|eid|holi|new year|summer|winter|the festival)|end of (?:the )?(?:week|month|year)|sometime": (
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
     r"\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|asap|urgent|quickly|soon",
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
    for pattern, label in FEATURES:
        for m in re.finditer(pattern, text, re.I):
            yield m.start(), m.end(), m.group(0), label
            break
