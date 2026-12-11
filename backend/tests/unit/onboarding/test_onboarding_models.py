import pytest
from pydantic import ValidationError

from eneo.onboarding.onboarding_models import (
    AI_EXPERIENCE_POINTS,
    WORK_PREFERENCE_POINTS,
    AiExperience,
    OnboardingAnswers,
    OnboardingLevel,
    WorkPreference,
    level_for,
)

A = OnboardingLevel.ADVANCED
S = OnboardingLevel.STANDARD

# The same table as in the plan: one row per work preference answer,
# one column per AI experience answer.
AI_COLUMNS = [
    AiExperience.REGULARLY,
    AiExperience.SOMETIMES,
    AiExperience.TRIED,
    AiExperience.NEVER,
]
# fmt: off
MATRIX = {
    WorkPreference.MANY_FEATURES: [A, A, S, S],
    WorkPreference.EXPLORE:       [A, S, S, S],
    WorkPreference.SIMPLE:        [S, S, S, S],
    WorkPreference.GUIDED:        [S, S, S, S],
}
# fmt: on

CASES = [
    (preference, ai, level)
    for preference, row in MATRIX.items()
    for ai, level in zip(AI_COLUMNS, row, strict=True)
]


@pytest.mark.parametrize(("preference", "ai", "expected"), CASES)
def test_level_matches_the_matrix_in_the_plan(
    preference: WorkPreference, ai: AiExperience, expected: OnboardingLevel
):
    answers = OnboardingAnswers(work_preference=preference, ai_experience=ai)
    assert level_for(answers) is expected


def test_matrix_covers_every_combination():
    assert set(MATRIX) == set(WorkPreference)
    assert set(AI_COLUMNS) == set(AiExperience)
    assert len(CASES) == 16


def test_four_points_is_standard_and_five_is_advanced():
    four = OnboardingAnswers(work_preference="explore", ai_experience="sometimes")
    five = OnboardingAnswers(work_preference="explore", ai_experience="regularly")
    assert level_for(four) is S
    assert level_for(five) is A


def test_every_answer_has_points_from_zero_to_three():
    assert set(WORK_PREFERENCE_POINTS) == set(WorkPreference)
    assert set(AI_EXPERIENCE_POINTS) == set(AiExperience)
    assert sorted(WORK_PREFERENCE_POINTS.values()) == [0, 1, 2, 3]
    assert sorted(AI_EXPERIENCE_POINTS.values()) == [0, 1, 2, 3]


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"work_preference": "explore"},
        {"ai_experience": "sometimes"},
        {"work_preference": "expert", "ai_experience": "sometimes"},
        {"work_preference": 3, "ai_experience": 3},
    ],
)
def test_incomplete_or_unknown_answers_are_rejected(payload: dict):
    with pytest.raises(ValidationError):
        OnboardingAnswers.model_validate(payload)


def test_a_score_sent_by_the_client_is_ignored():
    answers = OnboardingAnswers.model_validate(
        {"work_preference": "guided", "ai_experience": "never", "score": 9}
    )
    assert level_for(answers) is S
