import { db } from '../database';
import type { OllamaEmbeddingResponse, AiManagerConfig, EmbeddingResult } from './types';
import { DEFAULT_AI_CONFIG } from './types';

interface ProductWithEmbedding {
	id: number;
	name: string;
	embedding: string | null;
	character_names: string | null;
}

/**
 * Manages AI-related functionality including embeddings via Ollama.
 * Provides LLM-based services for other parts of the application.
 */
export class AiManager {
	private config: AiManagerConfig;
	private initialized: boolean = false;

	constructor(config: Partial<AiManagerConfig> = {}) {
		this.config = { ...DEFAULT_AI_CONFIG, ...config };
	}

	/**
	 * Initialize the AI manager and verify Ollama connectivity.
	 */
	async initialize(): Promise<void> {
		if (this.initialized) return;

		try {
			// Test Ollama connectivity with a simple embedding request
			await this.generateEmbedding('test');
			this.initialized = true;
			console.log(`🤖 AI Manager initialized with model: ${this.config.embeddingModel}`);
		} catch (error) {
			console.error('❌ Failed to initialize AI Manager:', error);
			throw new Error(`Failed to connect to Ollama at ${this.config.ollamaBaseUrl}. Make sure Ollama is running and the model ${this.config.embeddingModel} is pulled.`);
		}
	}

	/**
	 * Generate an embedding for the given text using Ollama.
	 */
	async generateEmbedding(text: string): Promise<EmbeddingResult> {
		const response = await fetch(`${this.config.ollamaBaseUrl}/api/embed`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				model: this.config.embeddingModel,
				input: text.toLowerCase(),
			}),
		});

		if (!response.ok) {
			const errorText = await response.text();
			throw new Error(`Ollama API error: ${response.status} - ${errorText}`);
		}

		const data = await response.json() as OllamaEmbeddingResponse;

		if (!data.embeddings || data.embeddings.length === 0) {
			throw new Error('No embeddings returned from Ollama');
		}

		return {
			embedding: data.embeddings[0],
			text,
			model: data.model,
		};
	}

	/**
	 * Calculate cosine similarity between two embedding vectors.
	 * Returns a value between -1 and 1, where 1 means identical.
	 */
	cosineSimilarity(a: number[], b: number[]): number {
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
	 * Check if two sets of character names match.
	 * Matching is case-insensitive and partial (e.g., "Miku" matches "Hatsune Miku").
	 * Both sets must have at least one matching character.
	 */
	characterNamesMatch(newCharacterNames: string[], existingCharacterNames: string[]): boolean {
		// If either set is empty, they don't match (we need character info for both)
		if (newCharacterNames.length === 0 || existingCharacterNames.length === 0) {
			return false;
		}

		// Normalize names: lowercase and trim whitespace
		const normalizedNew = newCharacterNames.map(n => n.toLowerCase().trim());
		const normalizedExisting = existingCharacterNames.map(n => n.toLowerCase().trim());

		// Check if any new name partially matches any existing name (or vice versa)
		for (const newName of normalizedNew) {
			for (const existingName of normalizedExisting) {
				// Partial match: either contains the other
				if (newName.includes(existingName) || existingName.includes(newName)) {
					return true;
				}
			}
		}

		return false;
	}

	/**
	 * Find a similar product in the database based on embedding similarity AND character name matching.
	 * Both conditions must be met for a product to be considered a match.
	 * 
	 * @param embedding - The embedding of the product to match
	 * @param newCharacterNames - Character names from the new product (for matching)
	 * @param excludeShopId - Optional shop ID to exclude from search (for cross-shop matching)
	 * @param threshold - Similarity threshold (default from config)
	 * @returns Product ID if a similar product is found, null otherwise
	 */
	async findSimilarProduct(
		embedding: number[],
		newCharacterNames: string[] = [],
		excludeShopId?: number,
		threshold?: number
	): Promise<number | null> {
		const similarityThreshold = threshold ?? this.config.similarityThreshold;

		// Get all products with embeddings, optionally excluding a specific shop
		let query = `
			SELECT DISTINCT p.id, p.name, p.embedding, p.character_names
			FROM products p
			WHERE p.embedding IS NOT NULL
		`;

		let products: ProductWithEmbedding[];
		if (excludeShopId !== undefined) {
			// Exclude products that ONLY exist in the specified shop
			// (We still want to match with products that exist in OTHER shops)
			products = db.prepare(query).all() as ProductWithEmbedding[];
		} else {
			products = db.prepare(query).all() as ProductWithEmbedding[];
		}

		let bestMatch: { id: number; similarity: number; name: string } | null = null;

		for (const product of products) {
			if (!product.embedding) continue;

			try {
				const productEmbedding = JSON.parse(product.embedding) as number[];
				const similarity = this.cosineSimilarity(embedding, productEmbedding);

				// First check: embedding similarity must pass threshold
				if (similarity >= similarityThreshold) {
					// Second check: character names must match
					let existingCharacterNames: string[] = [];
					if (product.character_names) {
						try {
							existingCharacterNames = JSON.parse(product.character_names) as string[];
						} catch {
							// Invalid JSON, treat as no character names
						}
					}

					// Only merge if character names match
					if (this.characterNamesMatch(newCharacterNames, existingCharacterNames)) {
						if (!bestMatch || similarity > bestMatch.similarity) {
							bestMatch = { id: product.id, similarity, name: product.name };
						}
					} else {
						console.log(`⚠️ Embedding match found for "${product.name}" (similarity: ${similarity.toFixed(4)}) but character names don't match - skipping merge`);
					}
				}
			} catch (error) {
				console.error(`Error parsing embedding for product ${product.id}:`, error);
			}
		}

		if (bestMatch) {
			console.log(`🔗 Found similar product "${bestMatch.name}" (ID: ${bestMatch.id}) with similarity: ${bestMatch.similarity.toFixed(4)} and matching characters`);
		}

		return bestMatch?.id ?? null;
	}

	/**
	 * Store an embedding for a product in the database.
	 */
	storeProductEmbedding(productId: number, embedding: number[]): void {
		const embeddingJson = JSON.stringify(embedding);
		db.prepare('UPDATE products SET embedding = ? WHERE id = ?').run(embeddingJson, productId);
	}

	/**
	 * Extract character names from a product name using LLM.
	 * Uses Ollama's JSON format for structured output.
	 */
	async extractCharacterNames(productName: string): Promise<string[]> {
		const prompt = `Extract the character name(s) from this product listing. The product is likely a Touhou fumo plush or similar anime/game merchandise.

Product name: "${productName}"

Return ONLY a JSON object with a "characters" array containing the character name(s). If no character name can be identified, return an empty array.

Examples:
- "Fumo Fumo Plush Reimu Hakurei" -> {"characters": ["Reimu Hakurei"]}
- "Marisa Kirisame & Alice Margatroid Set" -> {"characters": ["Marisa Kirisame", "Alice Margatroid"]}
- "Random Plush Toy" -> {"characters": []}`;

		try {
			const controller = new AbortController();
			const timeoutId = setTimeout(() => controller.abort(), 60000); // 60s timeout for model loading

			const response = await fetch(`${this.config.ollamaBaseUrl}/api/generate`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
				},
				body: JSON.stringify({
					model: 'ministral-3:3b',
					prompt,
					format: 'json',
					stream: false,
				}),
				signal: controller.signal,
			});

			clearTimeout(timeoutId);

			if (!response.ok) {
				const errorText = await response.text();
				console.error(`Ollama API error during character extraction: ${response.status} - ${errorText}`);
				return [];
			}

			const data = await response.json() as { response: string };

			try {
				const parsed = JSON.parse(data.response);
				if (parsed.characters && Array.isArray(parsed.characters)) {
					console.log(`🎭 Extracted characters from "${productName}": ${parsed.characters.join(', ') || 'none'}`);
					return parsed.characters;
				}
			} catch (parseError) {
				console.error('Failed to parse character extraction response:', data.response);
			}

			return [];
		} catch (error) {
			if (error instanceof Error && error.name === 'AbortError') {
				console.error('Character extraction timed out');
			} else {
				console.error('Error during character extraction:', error);
			}
			return [];
		}
	}

	/**
	 * Store character names for a product in the database.
	 */
	storeCharacterNames(productId: number, characterNames: string[]): void {
		const namesJson = JSON.stringify(characterNames);
		db.prepare('UPDATE products SET character_names = ? WHERE id = ?').run(namesJson, productId);
	}

	/**
	 * Get the current configuration.
	 */
	getConfig(): AiManagerConfig {
		return { ...this.config };
	}

	/**
	 * Update the similarity threshold.
	 */
	setSimilarityThreshold(threshold: number): void {
		if (threshold < 0 || threshold > 1) {
			throw new Error('Similarity threshold must be between 0 and 1');
		}
		this.config.similarityThreshold = threshold;
	}

	/**
	 * Check if the AI manager is initialized.
	 */
	isInitialized(): boolean {
		return this.initialized;
	}
}

// Singleton instance
let aiManagerInstance: AiManager | null = null;

/**
 * Get the singleton AI manager instance.
 */
export function getAiManager(): AiManager {
	if (!aiManagerInstance) {
		aiManagerInstance = new AiManager();
	}
	return aiManagerInstance;
}
