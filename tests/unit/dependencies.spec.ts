import { createRequire } from 'node:module';
import * as cheerio from 'cheerio';
import { expect } from 'chai';
import * as domUtils from 'domutils';
import { hasChildren, isCDATA, isComment, isDirective, isDocument, isTag, isText } from 'domhandler';

const require = createRequire(import.meta.url);
const guards = { isTag, isCDATA, isText, isComment, isDocument, isDirective, hasChildren };
const guardNames = Object.keys(guards) as Array<keyof typeof guards>;
const adapter = domUtils as unknown as typeof guards;

describe('HTML parser dependency compatibility', () => {
  it('supports Cheerio selectors with patched domutils', () => {
    const $ = cheerio.load('<html lang="en"><head><title>Hello</title></head><body><div class="title"><h1>Heading</h1></div></body></html>');

    expect($('title').text()).to.equal('Hello');
    expect($('html').attr('lang')).to.equal('en');
    expect($('.title h1').text()).to.equal('Heading');
  });

  it('restores the DOM type guards expected by Cheerio', () => {
    const $ = cheerio.load('<html><head><title>Title</title></head><body><p>Text</p></body></html>');

    for (const name of guardNames) {
      expect(adapter[name], name).to.be.a('function');
    }
    expect(adapter.isTag($('p')[0])).to.equal(true);
    expect(adapter.isText($('p')[0].children[0])).to.equal(true);
    expect(adapter.hasChildren($('p')[0])).to.equal(true);
    expect(adapter.isDocument($.root()[0])).to.equal(true);
  });

  it('supports CommonJS Cheerio consumers', () => {
    const cjs = require('cheerio') as typeof cheerio;
    const $ = cjs.load('<article><h1>CommonJS</h1></article>');

    expect($('article h1').text()).to.equal('CommonJS');
  });

  it('keeps the semver 7 API hoisted at the project root', () => {
    const semver = require('semver') as { subset: (subRange: string, superRange: string) => boolean };

    expect(semver.subset('^15.0.14', '>=15.0.14')).to.equal(true);
    expect(require('semver/functions/clean')).to.be.a('function');
  });
});
