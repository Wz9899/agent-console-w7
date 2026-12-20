import type { DomainInfo, ParseStage } from '@shared/api.interface';

const CLAUSE_SPLIT_REGEX = /[,，;；。!！?？\n]+|(?:然后|接着|最后|并且|同时|之后|以后)|再(?=[去来把查定改跑做])/u;
const LEADING_CONNECTOR_REGEX = /^(?:先|然后|接着|最后|再|并且|同时)\s*/u;
const TRAILING_PUNCT_REGEX = /[、，,;；和及并\s]+$/u;

interface KeywordMatch {
  domainKey: string;
  start: number;
  end: number;
  keyword: string;
}

function pickMatches(text: string, domains: DomainInfo[]): KeywordMatch[] {
  const lower = text.toLowerCase();
  const all: KeywordMatch[] = [];
  for (const domain of domains) {
    if (domain.key === 'unclassified') continue;
    for (const rawKw of domain.keywords) {
      const kw = rawKw.trim();
      if (!kw) continue;
      const idx = lower.indexOf(kw.toLowerCase());
      if (idx >= 0) {
        all.push({ domainKey: domain.key, start: idx, end: idx + kw.length, keyword: kw });
      }
    }
  }
  all.sort((a, b) => {
    const lenDiff = b.keyword.length - a.keyword.length;
    return lenDiff !== 0 ? lenDiff : a.start - b.start;
  });
  const kept: KeywordMatch[] = [];
  for (const m of all) {
    const overlaps = kept.some((k) => m.start < k.end && k.start < m.end);
    if (!overlaps) kept.push(m);
  }
  kept.sort((a, b) => a.start - b.start);
  return kept;
}

function inferDomainKey(text: string, domains: DomainInfo[]): string {
  const matches = pickMatches(text, domains);
  if (matches.length === 0) return 'unclassified';
  const scores = new Map<string, number>();
  for (const m of matches) {
    scores.set(m.domainKey, (scores.get(m.domainKey) ?? 0) + m.keyword.length);
  }
  let bestKey = 'unclassified';
  let bestScore = 0;
  let bestOrder = Number.MAX_SAFE_INTEGER;
  for (const domain of domains) {
    const score = scores.get(domain.key) ?? 0;
    if (score <= 0) continue;
    if (score > bestScore || (score === bestScore && domain.sortOrder < bestOrder)) {
      bestKey = domain.key;
      bestScore = score;
      bestOrder = domain.sortOrder;
    }
  }
  return bestKey;
}

function cleanSegment(text: string): string {
  return text
    .trim()
    .replace(LEADING_CONNECTOR_REGEX, '')
    .replace(TRAILING_PUNCT_REGEX, '')
    .trim();
}

interface RawSegment {
  text: string;
  domainKey: string;
}

function splitClause(clause: string, domains: DomainInfo[]): RawSegment[] {
  const text = clause.trim();
  if (!text) return [];
  const matches = pickMatches(text, domains);
  const distinct = new Set(matches.map((m) => m.domainKey));
  if (distinct.size <= 1) {
    return [{ text, domainKey: inferDomainKey(text, domains) }];
  }
  const boundaries = Array.from(new Set(matches.map((m) => m.start))).sort((a, b) => a - b);
  const pieces: RawSegment[] = [];
  for (let i = 0; i < boundaries.length; i += 1) {
    const start = boundaries[i];
    const end = boundaries[i + 1] ?? text.length;
    const piece = cleanSegment(text.slice(start, end));
    if (!piece) continue;
    pieces.push({ text: piece, domainKey: inferDomainKey(piece, domains) });
  }
  const merged: RawSegment[] = [];
  let pendingPrefix = '';
  for (const piece of pieces) {
    if (piece.domainKey === 'unclassified') {
      pendingPrefix = pendingPrefix ? `${pendingPrefix} ${piece.text}` : piece.text;
      continue;
    }
    merged.push({
      text: pendingPrefix ? `${pendingPrefix} ${piece.text}` : piece.text,
      domainKey: piece.domainKey,
    });
    pendingPrefix = '';
  }
  if (pendingPrefix) {
    if (merged.length > 0) {
      merged[merged.length - 1].text += ` ${pendingPrefix}`;
    } else {
      merged.push({ text: pendingPrefix, domainKey: 'unclassified' });
    }
  }
  return merged;
}

export function parseRequestText(rawText: string, domains: DomainInfo[]): ParseStage[] {
  const normalized = rawText.replace(/\r/g, '').trim();
  const clauses = normalized
    .split(CLAUSE_SPLIT_REGEX)
    .map((c) => cleanSegment(c))
    .filter((c) => c.length > 0);
  const segments: RawSegment[] = [];
  for (const clause of clauses) {
    segments.push(...splitClause(clause, domains));
  }
  const withDomains: RawSegment[] = [];
  let carry = '';
  for (const seg of segments) {
    if (seg.domainKey === 'unclassified') {
      carry = carry ? `${carry}，${seg.text}` : seg.text;
      continue;
    }
    withDomains.push({
      text: carry ? `${carry}，${seg.text}` : seg.text,
      domainKey: seg.domainKey,
    });
    carry = '';
  }
  if (carry) {
    if (withDomains.length > 0) {
      withDomains[withDomains.length - 1].text += `，${carry}`;
    } else {
      withDomains.push({ text: carry, domainKey: 'unclassified' });
    }
  }
  const collapsed: RawSegment[] = [];
  const indexByDomain = new Map<string, number>();
  for (const seg of withDomains) {
    const existing = indexByDomain.get(seg.domainKey);
    if (existing !== undefined) {
      const target = collapsed[existing];
      if (!target.text.includes(seg.text)) target.text = `${target.text}，${seg.text}`;
      continue;
    }
    indexByDomain.set(seg.domainKey, collapsed.length);
    collapsed.push({ text: seg.text, domainKey: seg.domainKey });
  }
  const limited = collapsed.slice(0, 8);

  const domainMap = new Map(domains.map((d) => [d.key, d]));
  return limited.map((seg, index) => {
    const domain = domainMap.get(seg.domainKey);
    const title = seg.text.length >= 4 ? seg.text.slice(0, 80) : domain?.name ?? seg.text;
    const credentials = domain?.credentials ?? [];
    const credentialText =
      credentials.length > 0 ? credentials.map((c) => c.name).join('、') : '无';
    const matchedKeywords = Array.from(
      new Set(
        pickMatches(seg.text, domains)
          .filter((match) => match.domainKey === seg.domainKey)
          .map((match) => match.keyword),
      ),
    );
    return {
      title,
      description: `来自诉求：${seg.text}；承接域：${domain?.name ?? '未分类'}；需提交凭证：${credentialText}`,
      domainKey: seg.domainKey,
      dependsOnIndex: index === 0 ? null : index - 1,
      requiresApproval: domain?.highRisk ?? false,
      credentialsRequired: credentials,
      matchedKeywords,
    };
  });
}
