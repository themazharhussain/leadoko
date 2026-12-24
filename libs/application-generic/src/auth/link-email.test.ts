import { describe, expect, it } from 'vitest';
import { chooseLinkEmail, inviteFromMetadata, LINK_EMAIL_METADATA_KEY, linkEmailFromMetadata } from './link-email.js';

describe('chooseLinkEmail', () => {
  it('sends the sign-in link to a person signing in with an account', () => {
    expect(chooseLinkEmail('sign-in', true)).toBe('sign-in-link');
  });

  it('sends nothing to an address signing in without an account, so the form never emails strangers', () => {
    expect(chooseLinkEmail('sign-in', false)).toBe('none');
  });

  it('sends the sign-in link that creates the account to a new person signing up', () => {
    expect(chooseLinkEmail('sign-up', false)).toBe('sign-in-link');
  });

  it('tells a person signing up again that they already have an account, with a link to it', () => {
    expect(chooseLinkEmail('sign-up', true)).toBe('existing-account-link');
  });
});

describe('linkEmailFromMetadata', () => {
  it('reads our choice from the metadata', () => {
    expect(linkEmailFromMetadata({ [LINK_EMAIL_METADATA_KEY]: 'existing-account-link' })).toBe('existing-account-link');
    expect(linkEmailFromMetadata({ [LINK_EMAIL_METADATA_KEY]: 'sign-in-link' })).toBe('sign-in-link');
  });

  it('falls back to the plain sign-in link for anything else', () => {
    expect(linkEmailFromMetadata(undefined)).toBe('sign-in-link');
    expect(linkEmailFromMetadata({ [LINK_EMAIL_METADATA_KEY]: 'none' })).toBe('sign-in-link');
    expect(linkEmailFromMetadata({ other: 'existing-account-link' })).toBe('sign-in-link');
  });
});

describe('inviteFromMetadata', () => {
  it('reads an invite only when the key says so and both details are text', () => {
    const invite = { workspaceName: 'Acme Ltd', invitedBy: 'Anna Smith' };
    expect(inviteFromMetadata({ leadokoEmail: 'invite-link', invite })).toEqual(invite);
    expect(inviteFromMetadata({ leadokoEmail: 'sign-in-link', invite })).toBeNull();
    expect(inviteFromMetadata({ leadokoEmail: 'invite-link', invite: { workspaceName: 'Acme Ltd' } })).toBeNull();
    expect(inviteFromMetadata(undefined)).toBeNull();
  });
});
