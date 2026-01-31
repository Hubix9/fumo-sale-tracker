/**
 * Types for AI service integration
 */

/**
 * Response from Ollama embeddings API
 */
export interface OllamaEmbeddingResponse {
	model: string;
	embeddings: number[][];
}

/**
 * Result from embedding generation
 */
export interface EmbeddingResult {
	embedding: number[];
	text: string;
	model: string;
}

/**
 * Configuration for the AI manager
 */
export interface AiManagerConfig {
	/** Ollama API base URL */
	ollamaBaseUrl: string;
	/** Model to use for embeddings */
	embeddingModel: string;
	/** Similarity threshold for product matching (0-1) */
	similarityThreshold: number;
}

/**
 * Default configuration values
 */
export const DEFAULT_AI_CONFIG: AiManagerConfig = {
	ollamaBaseUrl: 'http://localhost:11434',
	embeddingModel: 'embeddinggemma:latest',
	similarityThreshold: 0.80,
};
