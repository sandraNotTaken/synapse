export interface CardData {
  id: string;
  front: string;
  back: string;
  confidence: number; // 1 = Again, 2 = Hard, 3 = Good, 4 = Easy
  interval: number; // in days
  easeFactor: number; // baseline 2.5
  repetitions: number; // consecutive successful reviews
  dueDate: string | Date;
  deckId: string;
  deckTitle?: string;
  topicTitle?: string;
  courseTitle?: string;
  courseColor?: string;
  explanation?: string | null;
}

export interface ExamData {
  id: string;
  score: number;
  createdAt: string | Date;
  topicId?: string;
}

export interface WeakSpotItem {
  card: CardData;
  riskLevel: "critical" | "moderate" | "mild";
  reason: string;
  retentionEstimate: number; // 0 to 100
}

export interface ReadinessResult {
  score: number; // 0 to 100
  tier: "ready" | "solid" | "needs_review" | "critical" | "untested";
  title: string;
  badgeLabel: string;
  badgeColor: string;
  letterGrade: string;
  description: string;
  recommendation: string;
  retentionRate: number; // 0 to 100
  totalCardsCount: number;
  masteredCardsCount: number;
  weakCardsCount: number;
  overdueCardsCount: number;
  averageEase: number;
  weakSpots: WeakSpotItem[];
}

/**
 * Calculates Exam Readiness Score and diagnoses high-risk weak spots completely offline
 * using SuperMemo-2 spaced repetition decay, card confidence, and historical quiz/exam performance.
 */
export function calculateReadiness(
  cards: CardData[],
  exams: ExamData[] = []
): ReadinessResult {
  if (!cards || cards.length === 0) {
    return {
      score: 0,
      tier: "untested",
      title: "No Cards Created Yet",
      badgeLabel: "Untested",
      badgeColor: "bg-muted text-muted-foreground border-border",
      letterGrade: "--",
      description: "Create flashcards or study notes to diagnose your exam readiness.",
      recommendation: "Create a flashcard deck or scan document notes to start tracking retention.",
      retentionRate: 0,
      totalCardsCount: 0,
      masteredCardsCount: 0,
      weakCardsCount: 0,
      overdueCardsCount: 0,
      averageEase: 2.5,
      weakSpots: [],
    };
  }

  const now = Date.now();
  let totalRetentionSum = 0;
  let totalEaseSum = 0;
  let masteredCount = 0;
  let overdueCount = 0;
  const weakSpots: WeakSpotItem[] = [];

  cards.forEach((card) => {
    const ease = card.easeFactor || 2.5;
    totalEaseSum += ease;

    const dueTime = new Date(card.dueDate).getTime();
    const isOverdue = dueTime < now;
    const daysOverdue = isOverdue ? Math.max(0, (now - dueTime) / (1000 * 60 * 60 * 24)) : 0;
    if (isOverdue) overdueCount++;

    // Forgetting curve model: R = baseRetention * e^(-decayRate * daysOverdue / interval)
    // Cards with higher interval and higher repetitions resist decay significantly longer.
    const stability = Math.max(1, (card.interval || 1) * (1 + (card.repetitions || 0) * 0.25));
    const decayMultiplier = isOverdue
      ? Math.max(0.2, Math.exp(-0.35 * (daysOverdue / stability)))
      : 1.0;

    // Confidence baseline (1 = 25%, 2 = 50%, 3 = 80%, 4 = 100%)
    const confidenceScore =
      card.confidence === 1 ? 0.25 :
      card.confidence === 2 ? 0.50 :
      card.confidence === 3 ? 0.80 : 1.0;

    const repetitionWeight = Math.min((card.repetitions || 0) / 3, 1) * 0.3;
    const baseRetention = confidenceScore * 0.7 + repetitionWeight;
    const effectiveRetention = Math.min(100, Math.max(5, Math.round(baseRetention * decayMultiplier * 100)));

    totalRetentionSum += effectiveRetention;

    if (card.confidence >= 4 && (card.repetitions || 0) >= 2) {
      masteredCount++;
    }

    // Determine Weak Spot status
    let isWeak = false;
    let riskLevel: "critical" | "moderate" | "mild" = "mild";
    let reason = "";

    if (card.confidence === 1 || effectiveRetention < 45) {
      isWeak = true;
      riskLevel = "critical";
      reason = card.confidence === 1 ? "Failed on last review (Rated Again)" : "Severe memory decay";
    } else if (card.confidence === 2 || (card.repetitions || 0) === 0 || effectiveRetention < 65) {
      isWeak = true;
      riskLevel = "moderate";
      reason = card.confidence === 2 ? "Struggled on review (Rated Hard)" : "Zero consecutive recall runs";
    } else if (isOverdue && daysOverdue >= 3) {
      isWeak = true;
      riskLevel = "mild";
      reason = `${Math.round(daysOverdue)} days overdue for spaced revision`;
    } else if (ease < 2.0) {
      isWeak = true;
      riskLevel = "mild";
      reason = "Consistently low ease factor";
    }

    if (isWeak) {
      weakSpots.push({
        card,
        riskLevel,
        reason,
        retentionEstimate: effectiveRetention,
      });
    }
  });

  // Sort weak spots: critical first, then lowest retention
  weakSpots.sort((a, b) => {
    const riskPriority = { critical: 3, moderate: 2, mild: 1 };
    if (riskPriority[b.riskLevel] !== riskPriority[a.riskLevel]) {
      return riskPriority[b.riskLevel] - riskPriority[a.riskLevel];
    }
    return a.retentionEstimate - b.retentionEstimate;
  });

  const cardRetentionRate = Math.round(totalRetentionSum / cards.length);
  const averageEase = Number((totalEaseSum / cards.length).toFixed(2));

  // Blend with practice exam scores if available (40% exam score, 60% card retention)
  let finalScore = cardRetentionRate;
  if (exams.length > 0) {
    const examAvg = Math.round(exams.reduce((sum, e) => sum + e.score, 0) / exams.length);
    finalScore = Math.round(cardRetentionRate * 0.65 + examAvg * 0.35);
  }

  // Tier, Grade & Recommendations
  let tier: ReadinessResult["tier"] = "ready";
  let title = "Exam Ready";
  let badgeLabel = "Optimal Retention";
  let badgeColor = "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30";
  let letterGrade = "A";
  let description = "You have high retention and low memory decay across this material.";
  let recommendation = "Maintain light daily reviews to prevent forgetting before test day.";

  if (finalScore >= 92) {
    letterGrade = "A+";
    title = "Exceptional Mastery";
  } else if (finalScore >= 85) {
    letterGrade = "A";
    title = "Exam Ready";
  } else if (finalScore >= 75) {
    tier = "solid";
    title = "Solid Foundation";
    badgeLabel = "Minor Gaps";
    badgeColor = "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30";
    letterGrade = "B+";
    description = "You understand core principles well, but a few concepts risk being forgotten.";
    recommendation = "Target the weak spots listed below to push your retention into the A range.";
  } else if (finalScore >= 60) {
    tier = "needs_review";
    title = "Needs Focused Revision";
    badgeLabel = "Vulnerable";
    badgeColor = "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30";
    letterGrade = "C+";
    description = "Multiple cards are overdue or were marked difficult during recent sessions.";
    recommendation = "Run an Emergency Weak-Spot Drill to lock in fragile memory traces.";
  } else {
    tier = "critical";
    title = "High Risk of Forgetting";
    badgeLabel = "Critical Gaps";
    badgeColor = "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30";
    letterGrade = "D";
    description = "High rate of memory decay. You are likely to forget these concepts under exam pressure.";
    recommendation = "Immediately drill the high-risk cards below before learning new topics.";
  }

  return {
    score: Math.min(100, Math.max(0, finalScore)),
    tier,
    title,
    badgeLabel,
    badgeColor,
    letterGrade,
    description,
    recommendation,
    retentionRate: cardRetentionRate,
    totalCardsCount: cards.length,
    masteredCardsCount: masteredCount,
    weakCardsCount: weakSpots.length,
    overdueCardsCount: overdueCount,
    averageEase,
    weakSpots: weakSpots.slice(0, 15), // Show top 15 priority weak spots
  };
}
