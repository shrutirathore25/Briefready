from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field

Status = Literal["confirmed", "unclear", "missing"]


# ---- what the AI may return (untrusted) ----
class AIReq(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str
    evidence: str


class AIUnclear(BaseModel):
    model_config = ConfigDict(extra="ignore")
    item: str
    evidence: str
    why: str = ""
    question: str = ""


class AIMissing(BaseModel):
    model_config = ConfigDict(extra="ignore")
    label: str
    why: str = ""
    question: str = ""


class AIProposal(BaseModel):
    model_config = ConfigDict(extra="ignore")
    project_type: str = "general"
    requirements: List[AIReq] = Field(default_factory=list)
    unclear: List[AIUnclear] = Field(default_factory=list)
    missing: List[AIMissing] = Field(default_factory=list)


# ---- our API contract ----
class AnalyzeRequest(BaseModel):
    text: str = Field(min_length=15, max_length=2000)


class Span(BaseModel):
    start: int
    end: int


class Item(BaseModel):
    id: str
    status: Status
    label: str
    evidence: Optional[str] = None
    span: Optional[Span] = None
    why: Optional[str] = None
    question: Optional[str] = None
    priority: str = "Medium"
    source: str = "ai"
    confidence: int = 70


class CheckItem(BaseModel):
    text: str
    done: bool = False
    tbc: bool = False


class Question(BaseModel):
    priority: str
    text: str


class AnalyzeResponse(BaseModel):
    original: str
    project_type: str
    mode: Literal["ai", "fallback"]
    notes: List[str]
    items: List[Item]
    brief_markdown: str
    checklist: List[CheckItem]
    questions: List[Question]
