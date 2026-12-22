/**
 * Hybrid Retriever: BM25 Keyword Search + TF-IDF Cosine Vector Similarity
 * combined with Reciprocal Rank Fusion (RRF) and query-term coverage reranking.
 *
 * Designed for clarity and zero external vector-DB infrastructure inside the
 * live preview. (The companion /python_backend/ uses FAISS + BGE-small-en-v1.5
 * + BM25 + Cross-encoder for local hackathon deployment.)
 */

import type { DocumentChunk, RetrievedChunk } from '../types.ts';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for',
  'from', 'how', 'i', 'if', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or',
  'the', 'this', 'to', 'what', 'when', 'where', 'which', 'who', 'will', 'with',
  'about', 'am', 'get', 'have', 'should', 'tell', 'there', 'would', 'you', 'your',
]);

const SPELLING_NORMALIZATIONS: Record<string, string> = {
  unauthorised: 'unauthorized',
  authorised: 'authorized',
  honours: 'honors',
  counselling: 'counseling',
  cancelled: 'canceled',
  cancellation: 'cancelation',
  programme: 'program',
  penalised: 'penalized',
  recognised: 'recognized',
};

/**
 * Simple tokenizer that preserves numbers and percentages (e.g., "75%", "4.2")
 * and normalizes common UK/US academic spelling variants.
 */
function tokenize(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .match(/[a-z0-9]+(?:[.%][0-9]+)?%?/g) || [];
  return rawTokens
    .map((t) => SPELLING_NORMALIZATIONS[t] || t)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function buildTermFrequency(tokens: string[]): Map<string, number> {
  const freq = new Map<string, number>();
  for (const t of tokens) {
    freq.set(t, (freq.get(t) || 0) + 1);
  }
  return freq;
}

/**
 * Performs hybrid BM25 + TF-IDF cosine retrieval with RRF fusion and
 * heading/coverage reranking, returning top-k relevant document chunks.
 */
export function retrieveRelevantChunks(
  query: string,
  chunks: DocumentChunk[],
  topK = 6
): RetrievedChunk[] {
  if (!query.trim() || chunks.length === 0) {
    return [];
  }

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) {
    return [];
  }
  const uniqueQueryTerms = Array.from(new Set(queryTokens));

  // Pre-tokenize all chunks (giving headings extra weight for relevance).
  const docs = chunks.map((chunk) => {
    const bodyTokens = tokenize(chunk.content);
    const headingTokens = tokenize(chunk.section_heading);
    const tokens = [...headingTokens, ...headingTokens, ...bodyTokens];
    return {
      chunk,
      tokens,
      tf: buildTermFrequency(tokens),
      length: tokens.length || 1,
      headingText: chunk.section_heading.toLowerCase(),
    };
  });

  const N = docs.length;
  const avgDocLen = docs.reduce((sum, d) => sum + d.length, 0) / N;

  // Document frequency for each token.
  const df = new Map<string, number>();
  for (const doc of docs) {
    for (const term of doc.tf.keys()) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }

  // BM25 constants (standard Okapi BM25 values).
  const k1 = 1.5;
  const b = 0.75;

  // Build query TF-IDF vector.
  const queryTf = buildTermFrequency(queryTokens);
  const queryVec = new Map<string, number>();
  let queryNormSq = 0;
  for (const [term, count] of queryTf.entries()) {
    const docFreq = df.get(term) || 0;
    if (docFreq === 0) continue;
    const idf = Math.log((N + 1) / (docFreq + 0.5)) + 1;
    const w = (1 + Math.log(count)) * idf;
    queryVec.set(term, w);
    queryNormSq += w * w;
  }
  const queryNorm = Math.sqrt(queryNormSq) || 1;

  // Score every chunk with BM25 and Cosine TF-IDF similarity.
  const scored = docs.map((doc) => {
    let bm25 = 0;
    let dotProduct = 0;
    let docNormSq = 0;
    const matchedTerms: string[] = [];

    for (const term of uniqueQueryTerms) {
      const freq = doc.tf.get(term) || 0;
      if (freq > 0) {
        matchedTerms.push(term);
        const docFreq = df.get(term) || 0;
        const bm25Idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
        const denom = freq + k1 * (1 - b + (b * doc.length) / avgDocLen);
        bm25 += bm25Idf * ((freq * (k1 + 1)) / denom);

        const qw = queryVec.get(term) || 0;
        const dwIdf = Math.log((N + 1) / (docFreq + 0.5)) + 1;
        const dw = (1 + Math.log(freq)) * dwIdf;
        dotProduct += qw * dw;
      }
    }

    for (const [term, freq] of doc.tf.entries()) {
      const docFreq = df.get(term) || 0;
      const dwIdf = Math.log((N + 1) / (docFreq + 0.5)) + 1;
      const dw = (1 + Math.log(freq)) * dwIdf;
      docNormSq += dw * dw;
    }

    const vectorScore = docNormSq > 0 ? dotProduct / (queryNorm * Math.sqrt(docNormSq)) : 0;

    return {
      chunk: doc.chunk,
      bm25,
      vectorScore,
      matchedTerms,
      headingBonus: uniqueQueryTerms.some((t) => doc.headingText.includes(t)) ? 0.15 : 0,
      coverageBonus: matchedTerms.length / uniqueQueryTerms.length,
    };
  });

  // Reciprocal Rank Fusion (RRF) between BM25 and Vector rankings.
  const byBm25 = [...scored].sort((a, b) => b.bm25 - a.bm25);
  const byVec = [...scored].sort((a, b) => b.vectorScore - a.vectorScore);

  const bm25Rank = new Map<string, number>();
  const vecRank = new Map<string, number>();
  byBm25.forEach((s, idx) => bm25Rank.set(s.chunk.chunk_id, idx + 1));
  byVec.forEach((s, idx) => vecRank.set(s.chunk.chunk_id, idx + 1));

  const RRF_K = 60;
  const fused: RetrievedChunk[] = scored
    .filter((s) => s.matchedTerms.length > 0)
    .map((s) => {
      const r1 = bm25Rank.get(s.chunk.chunk_id) || N;
      const r2 = vecRank.get(s.chunk.chunk_id) || N;
      const rrf = 1 / (RRF_K + r1) + 1 / (RRF_K + r2);
      const rerankScore = rrf * 30 + s.coverageBonus * 0.4 + s.headingBonus;
      return {
        ...s.chunk,
        bm25_score: Math.round(s.bm25 * 1000) / 1000,
        vector_score: Math.round(s.vectorScore * 1000) / 1000,
        combined_score: Math.round(rerankScore * 1000) / 1000,
        matched_terms: s.matchedTerms,
      };
    });

  fused.sort((a, b) => b.combined_score - a.combined_score);
  return fused.slice(0, topK);
}
