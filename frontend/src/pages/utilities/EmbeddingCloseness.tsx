import { useState } from 'react';

interface SimilarityResult {
	similarity: number;
	text1Length: number;
	text2Length: number;
	model: string;
	embeddingDimension: number;
}

export function EmbeddingCloseness() {
	const [model, setModel] = useState('embeddinggemma:latest');
	const [text1, setText1] = useState('');
	const [text2, setText2] = useState('');
	const [loading, setLoading] = useState(false);
	const [result, setResult] = useState<SimilarityResult | null>(null);
	const [error, setError] = useState<string | null>(null);

	const calculateSimilarity = async () => {
		if (!model.trim() || !text1.trim() || !text2.trim()) {
			setError('Please fill in all fields');
			return;
		}

		setLoading(true);
		setError(null);
		setResult(null);

		try {
			const response = await fetch('/api/utilities/embedding-similarity', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ model, text1, text2 }),
			});

			if (!response.ok) {
				const data = await response.json();
				throw new Error(data.details || data.error || 'Failed to calculate similarity');
			}

			const data = await response.json();
			setResult(data);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Unknown error occurred');
		} finally {
			setLoading(false);
		}
	};

	const getSimilarityColor = (similarity: number): string => {
		if (similarity >= 0.92) return 'text-success';
		if (similarity >= 0.8) return 'text-warning';
		return 'text-error';
	};

	const getSimilarityLabel = (similarity: number): string => {
		if (similarity >= 0.92) return 'High Match (Would merge)';
		if (similarity >= 0.8) return 'Moderate Match';
		if (similarity >= 0.5) return 'Low Match';
		return 'No Match';
	};

	return (
		<div className="card bg-base-100 shadow-xl">
			<div className="card-body">
				<h2 className="card-title">🧮 Embedding Similarity Calculator</h2>
				<p className="text-sm opacity-70">
					Compare two texts using Ollama embeddings and cosine similarity.
					This uses the same algorithm as product merging (threshold: 0.92).
				</p>

				<div className="form-control w-full">
					<label className="label">
						<span className="label-text">Ollama Model</span>
					</label>
					<input
						type="text"
						className="input input-bordered w-full font-mono"
						placeholder="embeddinggemma:latest"
						value={model}
						onChange={(e) => setModel(e.target.value)}
					/>
					<label className="label">
						<span className="label-text-alt text-base-content/60">
							Any Ollama embedding model (e.g., nomic-embed-text:v1.5, mxbai-embed-large)
						</span>
					</label>
				</div>

				<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
					<div className="form-control">
						<label className="label">
							<span className="label-text">Text 1</span>
						</label>
						<textarea
							className="textarea textarea-bordered h-32"
							placeholder="Enter first text..."
							value={text1}
							onChange={(e) => setText1(e.target.value)}
						/>
					</div>

					<div className="form-control">
						<label className="label">
							<span className="label-text">Text 2</span>
						</label>
						<textarea
							className="textarea textarea-bordered h-32"
							placeholder="Enter second text..."
							value={text2}
							onChange={(e) => setText2(e.target.value)}
						/>
					</div>
				</div>

				<div className="card-actions justify-end mt-4">
					<button
						className="btn btn-primary"
						onClick={calculateSimilarity}
						disabled={loading || !model.trim() || !text1.trim() || !text2.trim()}
					>
						{loading ? (
							<>
								<span className="loading loading-spinner loading-sm"></span>
								Calculating...
							</>
						) : (
							'Calculate Similarity'
						)}
					</button>
				</div>

				{error && (
					<div className="alert alert-error mt-4">
						<svg xmlns="http://www.w3.org/2000/svg" className="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
							<path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
						</svg>
						<span>{error}</span>
					</div>
				)}

				{result && (
					<div className="mt-4 p-4 bg-base-200 rounded-lg">
						<div className="text-center mb-4">
							<div className={`text-5xl font-bold ${getSimilarityColor(result.similarity)}`}>
								{(result.similarity * 100).toFixed(2)}%
							</div>
							<div className={`text-lg ${getSimilarityColor(result.similarity)}`}>
								{getSimilarityLabel(result.similarity)}
							</div>
						</div>

						<div className="divider">Details</div>

						<div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
							<div>
								<span className="opacity-70">Raw Similarity:</span>
								<span className="font-mono ml-2">{result.similarity.toFixed(6)}</span>
							</div>
							<div>
								<span className="opacity-70">Model:</span>
								<span className="font-mono ml-2">{result.model}</span>
							</div>
							<div>
								<span className="opacity-70">Embedding Dim:</span>
								<span className="font-mono ml-2">{result.embeddingDimension}</span>
							</div>
							<div>
								<span className="opacity-70">Text Lengths:</span>
								<span className="font-mono ml-2">{result.text1Length} / {result.text2Length}</span>
							</div>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
