from enum import StrEnum

from pydantic import BaseModel, Field

ONBOARDING_VERSION = 1
ADVANCED_THRESHOLD = 5


class WorkPreference(StrEnum):
    """Question 1: which way of working the user prefers."""

    MANY_FEATURES = "many_features"  # Många funktioner och anpassade inställningar
    EXPLORE = "explore"  # Utforska fler funktioner vid behov
    SIMPLE = "simple"  # Enkelt gränssnitt med det viktigaste
    GUIDED = "guided"  # Tydlig vägledning steg för steg


class AiExperience(StrEnum):
    """Question 2: how much the user has used AI tools."""

    REGULARLY = "regularly"  # Regelbundet, van att anpassa
    SOMETIMES = "sometimes"  # Ibland, känner till flera sätt
    TRIED = "tried"  # Provat några gånger
    NEVER = "never"  # Aldrig eller nästan aldrig


class OnboardingLevel(StrEnum):
    STANDARD = "standard"
    ADVANCED = "advanced"


WORK_PREFERENCE_POINTS = {
    WorkPreference.MANY_FEATURES: 3,
    WorkPreference.EXPLORE: 2,
    WorkPreference.SIMPLE: 1,
    WorkPreference.GUIDED: 0,
}
AI_EXPERIENCE_POINTS = {
    AiExperience.REGULARLY: 3,
    AiExperience.SOMETIMES: 2,
    AiExperience.TRIED: 1,
    AiExperience.NEVER: 0,
}


class OnboardingAnswers(BaseModel):
    work_preference: WorkPreference
    ai_experience: AiExperience


def level_for(answers: OnboardingAnswers) -> OnboardingLevel:
    score = (
        WORK_PREFERENCE_POINTS[answers.work_preference]
        + AI_EXPERIENCE_POINTS[answers.ai_experience]
    )
    return (
        OnboardingLevel.ADVANCED
        if score >= ADVANCED_THRESHOLD
        else OnboardingLevel.STANDARD
    )


class OnboardingStatePublic(BaseModel):
    required: bool = Field(
        description="Whether web-next should ask the onboarding questions now.",
    )
    level: OnboardingLevel | None = Field(
        description="The user's level; null until the user has completed onboarding once.",
    )


class OnboardingLevelUpdate(BaseModel):
    level: OnboardingLevel
