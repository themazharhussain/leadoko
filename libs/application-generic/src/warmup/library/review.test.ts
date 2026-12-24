import { describe, expect, it } from 'vitest';
import { passesReview, type ReviewVerdict, reviewProblems, reviewRequest } from './review.js';

const good: ReviewVerdict = {
  tooPushy: 0.05,
  readsAsTemplate: 0.1,
  naturalness: 'natural',
  confidence: 0.9,
  reason: 'reads like two people',
};

describe('passesReview', () => {
  it('keeps only natural threads that are not pushy, have no template feel and enough confidence', () => {
    expect(passesReview(good)).toBe(true);
    expect(passesReview({ ...good, tooPushy: 0.6 })).toBe(false);
    expect(passesReview({ ...good, tooPushy: 0.59 })).toBe(true);
    expect(passesReview({ ...good, readsAsTemplate: 0.8 })).toBe(false);
    expect(passesReview({ ...good, naturalness: 'mostly' })).toBe(false);
    expect(passesReview({ ...good, confidence: 0.69 })).toBe(false);
    expect(passesReview({ ...good, confidence: 0.7 })).toBe(true);
  });
});

describe('reviewRequest', () => {
  it('shows the subject and numbered messages from alternating senders', () => {
    const text = reviewRequest({
      topic: 'general',
      turns: [
        { subject: 'Lunch place', body: 'Any good lunch spots near you?' },
        { subject: 'Lunch place', body: 'The deli on the corner is decent.' },
      ],
    });
    expect(text).toBe(
      'Subject: Lunch place\n\nMessage 1, from A:\nAny good lunch spots near you?\n\nMessage 2, from B:\nThe deli on the corner is decent.'
    );
  });
});

describe('reviewProblems', () => {
  const good = {
    tooPushy: 0.1,
    readsAsTemplate: 0.1,
    naturalness: 'natural' as const,
    confidence: 0.9,
    reason: 'fine',
  };

  it('finds nothing in an answer that passes', () => {
    expect(reviewProblems(good)).toEqual([]);
  });

  it('names every rule an answer breaks', () => {
    expect(reviewProblems({ ...good, tooPushy: 0.7, naturalness: 'mostly', confidence: 0.5 })).toEqual([
      'review: too pushy',
      'review: naturalness mostly',
      'review: reviewer unsure',
    ]);
  });
});
