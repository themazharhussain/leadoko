import { describe, expect, it } from 'vitest';
import { classifyPage, websiteUsable } from './website-check.js';

const page = (html: string, status = 200, finalHost = 'hotel.co.uk') => ({ status, finalHost, html });

describe('classifyPage', () => {
  it('reads a working site’s title and description as plain text', () => {
    const html =
      '<html><head><title>Boutique Hotel in Earl&#39;s Court | Ellen</title>' +
      '<meta name="description" content="A family run hotel &amp; bar"></head></html>';
    expect(classifyPage(page(html))).toEqual({
      state: 'live',
      title: "Boutique Hotel in Earl's Court | Ellen",
      description: 'A family run hotel & bar',
    });
  });

  it('calls a registrar or seller holding page parked', () => {
    expect(classifyPage(page('<title>hotel.co.uk</title>', 200, 'www.godaddy.com'))).toEqual({ state: 'parked' });
    expect(classifyPage(page('<title>hotel.co.uk is for sale</title><p>Buy this domain</p>'))).toEqual({
      state: 'parked',
    });
  });

  it('tells a site that turns robots away from one with nothing at the homepage', () => {
    expect(classifyPage(page('Just a moment...', 403))).toEqual({ state: 'blocked' });
    expect(classifyPage(page('Not found', 404))).toEqual({ state: 'dead' });
  });
});

describe('websiteUsable', () => {
  it('keeps working and blocked sites, and drops parked and dead ones', () => {
    expect([websiteUsable({ state: 'live' }), websiteUsable({ state: 'blocked' })]).toEqual([true, true]);
    expect([websiteUsable({ state: 'parked' }), websiteUsable({ state: 'dead' })]).toEqual([false, false]);
  });
});
