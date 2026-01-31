import { EmbeddingCloseness } from './utilities/EmbeddingCloseness';
import { TextTools } from './utilities/TextTools';

export function Utilities() {
	return (
		<div className="max-w-4xl mx-auto space-y-6">
			<div className="flex justify-between items-center">
				<h1 className="text-3xl font-bold">🔧 Utilities</h1>
				<span className="badge badge-warning">Developer Tools</span>
			</div>

			<div className="alert alert-info">
				<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" className="stroke-current shrink-0 w-6 h-6">
					<path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
				</svg>
				<span>These utilities are for development and testing purposes.</span>
			</div>

			{/* Modular utilities - add more components here */}
			<TextTools />
			<EmbeddingCloseness />
		</div>
	);
}

export default Utilities;
