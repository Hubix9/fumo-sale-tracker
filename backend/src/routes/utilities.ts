import express, { Request, Response } from 'express';

const router = express.Router();

interface EmbeddingSimilarityRequest {
	model: string;
	text1: string;
	text2: string;
	ollamaBaseUrl?: string;
}

interface EmbeddingSimilarityResponse {
	similarity: number;
	text1Length: number;
	text2Length: number;
	model: string;
	embeddingDimension: number;
}

/**
 * Calculate cosine similarity between two embedding vectors.
 */
function cosineSimilarity(a: number[], b: number[]): number {
	if (a.length !== b.length) {
		throw new Error('Embedding vectors must have the same length');
	}

	let dotProduct = 0;
	let normA = 0;
	let normB = 0;

	for (let i = 0; i < a.length; i++) {
		dotProduct += a[i] * b[i];
		normA += a[i] * a[i];
		normB += b[i] * b[i];
	}

	const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
	if (magnitude === 0) return 0;

	return dotProduct / magnitude;
}

/**
 * Generate an embedding for text using Ollama.
 */
async function generateEmbedding(text: string, model: string, baseUrl: string): Promise<number[]> {
	const response = await fetch(`${baseUrl}/api/embed`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			model,
			input: text,
		}),
	});

	if (!response.ok) {
		const errorText = await response.text();
		throw new Error(`Ollama API error: ${response.status} - ${errorText}`);
	}

	const data = await response.json() as { embeddings: number[][]; model: string };

	if (!data.embeddings || data.embeddings.length === 0) {
		throw new Error('No embeddings returned from Ollama');
	}

	return data.embeddings[0];
}

/**
 * POST /api/utilities/embedding-similarity
 * Calculate the cosine similarity between two text strings using Ollama embeddings.
 */
router.post('/embedding-similarity', async (req: Request, res: Response) => {
	try {
		const { model, text1, text2, ollamaBaseUrl = 'http://localhost:11434' } = req.body as EmbeddingSimilarityRequest;

		// Validate inputs
		if (!model || typeof model !== 'string') {
			res.status(400).json({ error: 'Model is required and must be a string' });
			return;
		}
		if (!text1 || typeof text1 !== 'string') {
			res.status(400).json({ error: 'Text 1 is required and must be a string' });
			return;
		}
		if (!text2 || typeof text2 !== 'string') {
			res.status(400).json({ error: 'Text 2 is required and must be a string' });
			return;
		}

		// Generate embeddings for both texts
		const [embedding1, embedding2] = await Promise.all([
			generateEmbedding(text1, model, ollamaBaseUrl),
			generateEmbedding(text2, model, ollamaBaseUrl),
		]);

		// Calculate cosine similarity
		const similarity = cosineSimilarity(embedding1, embedding2);

		const response: EmbeddingSimilarityResponse = {
			similarity,
			text1Length: text1.length,
			text2Length: text2.length,
			model,
			embeddingDimension: embedding1.length,
		};

		res.json(response);
	} catch (error) {
		console.error('Error calculating embedding similarity:', error);
		res.status(500).json({
			error: 'Failed to calculate embedding similarity',
			details: error instanceof Error ? error.message : 'Unknown error',
		});
	}
});

export default router;
