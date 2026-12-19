from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Mode = Literal["chat", "summary", "flashcards", "quiz", "translate"]
Language = Literal["English", "Kannada", "Hindi", "French", "Spanish", "German"]


class Page(BaseModel):
    model_config = ConfigDict(extra="forbid")
    page: int = Field(ge=1, le=500)
    text: str = Field(min_length=1, max_length=16000)


class Run(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Mode
    pages: list[Page] = Field(min_length=1, max_length=8)
    question: str = Field(default="", max_length=800)
    previous: str = Field(default="", max_length=1200)
    language: Language = "English"

    @model_validator(mode="after")
    def validate_selection(self):
        if len({p.page for p in self.pages}) != len(self.pages):
            raise ValueError("Page numbers must be unique.")
        if sum(len(p.text) for p in self.pages) > 16000 or any(not p.text.strip() for p in self.pages):
            raise ValueError("Choose up to 16,000 characters of readable text.")
        if self.mode == "chat" and not self.question.strip():
            raise ValueError("Enter a question.")
        return self


class CitedText(BaseModel):
    text: str = Field(min_length=1, max_length=5000, description="Answer or translation")
    source: int = Field(ge=1, description="Numeric ID of the supporting excerpt")
    quote: str = Field(min_length=1, max_length=650, description="Exact substring copied from that excerpt")


class Card(CitedText):
    front: str = Field(min_length=1, max_length=500, description="Study question")


class Quiz(Card):
    choices: list[str] = Field(min_length=4, max_length=4)
    correct: int = Field(ge=0, le=3, description="Zero-based index of the correct choice")

    @field_validator("choices")
    @classmethod
    def distinct_choices(cls, choices):
        if any(not c.strip() or len(c) > 400 for c in choices) or len({c.strip().casefold() for c in choices}) != 4:
            raise ValueError("Provide four distinct choices.")
        return choices
