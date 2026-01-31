import { useState } from 'react';

export function TextTools() {
	const [input, setInput] = useState('');
	const [output, setOutput] = useState('');

	// Helper to process text
	const process = (fn: (s: string) => string) => {
		setOutput(fn(input));
	};

	// Casing
	const toUpperCase = () => process(s => s.toUpperCase());
	const toLowerCase = () => process(s => s.toLowerCase());
	const toTitleCase = () => process(s => s.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.substring(1).toLowerCase()));
	const toSentenceCase = () => process(s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase());

	// Developer Casing
	const toCamelCase = () => process(s => s.toLowerCase().replace(/[^a-zA-Z0-9]+(.)/g, (_, chr) => chr.toUpperCase()));
	const toSnakeCase = () => process(s => s.match(/[A-Z]{2,}(?=[A-Z][a-z]+[0-9]*|\b)|[A-Z]?[a-z]+[0-9]*|[A-Z]|[0-9]+/g)?.map(x => x.toLowerCase()).join('_') || s);
	const toKebabCase = () => process(s => s.match(/[A-Z]{2,}(?=[A-Z][a-z]+[0-9]*|\b)|[A-Z]?[a-z]+[0-9]*|[A-Z]|[0-9]+/g)?.map(x => x.toLowerCase()).join('-') || s);
	// PascalCase is just TitleCase but usually removing spaces, simplified here
	const toPascalCase = () => process(s => s.replace(/(\w)(\w*)/g, (_, g1, g2) => g1.toUpperCase() + g2.toLowerCase()).replace(/\s/g, ''));

	// Cleaning
	const trim = () => process(s => s.trim());
	const removeEmptyLines = () => process(s => s.replace(/^\s*[\r\n]/gm, ''));
	const removeExtraSpaces = () => process(s => s.replace(/\s+/g, ' ').trim());

	// Formatting
	const formatJson = () => {
		try {
			const obj = JSON.parse(input);
			setOutput(JSON.stringify(obj, null, 2));
		} catch (e) {
			setOutput('Invalid JSON: ' + (e instanceof Error ? e.message : String(e)));
		}
	};

	// Encoding
	const urlEncode = () => process(s => encodeURIComponent(s));
	const urlDecode = () => process(s => decodeURIComponent(s));
	const base64Encode = () => process(s => btoa(s));
	const base64Decode = () => {
		try {
			setOutput(atob(input));
		} catch {
			setOutput('Invalid Base64 string');
		}
	};

	const copyToClipboard = () => {
		navigator.clipboard.writeText(output);
	};

	const swap = () => {
		const temp = input;
		setInput(output);
		setOutput(temp);
	};

	return (
		<div className="card bg-base-100 shadow-xl">
			<div className="card-body">
				<h2 className="card-title mb-4">
					<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 mr-2">
						<path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12" />
					</svg>
					Text Tools
				</h2>

				<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
					{/* Input */}
					<div className="form-control">
						<label className="label">
							<span className="label-text">Input</span>
							<button className="btn btn-ghost btn-xs" onClick={() => setInput('')}>Clear</button>
						</label>
						<textarea
							className="textarea textarea-bordered h-48 font-mono text-sm leading-normal"
							placeholder="Enter text here..."
							value={input}
							onChange={(e) => setInput(e.target.value)}
						></textarea>
						<div className="label">
							<span className="label-text-alt">{input.length} chars</span>
						</div>
					</div>

					{/* Output */}
					<div className="form-control">
						<label className="label">
							<span className="label-text">Output</span>
							<div className="flex gap-2">
								<button className="btn btn-ghost btn-xs" onClick={swap} title="Swap Input/Output">Swap ⇄</button>
								<button className="btn btn-ghost btn-xs" onClick={copyToClipboard}>Copy</button>
							</div>
						</label>
						<textarea
							className="textarea textarea-bordered h-48 font-mono text-sm leading-normal"
							placeholder="Result will appear here..."
							value={output}
							readOnly
						></textarea>
						<div className="label">
							<span className="label-text-alt">{output.length} chars</span>
						</div>
					</div>
				</div>

				{/* Toolbar */}
				<div className="divider">Actions</div>
				<div className="flex flex-wrap gap-2">
					{/* Casing Group */}
					<div className="join">
						<button className="btn btn-sm join-item" onClick={toUpperCase}>UPPER</button>
						<button className="btn btn-sm join-item" onClick={toLowerCase}>lower</button>
						<button className="btn btn-sm join-item" onClick={toTitleCase}>Title Case</button>
						<button className="btn btn-sm join-item" onClick={toSentenceCase}>Sentence</button>
					</div>

					{/* Dev Casing Group */}
					<div className="join">
						<button className="btn btn-sm join-item" onClick={toCamelCase}>camelCase</button>
						<button className="btn btn-sm join-item" onClick={toPascalCase}>PascalCase</button>
						<button className="btn btn-sm join-item" onClick={toSnakeCase}>snake_case</button>
						<button className="btn btn-sm join-item" onClick={toKebabCase}>kebab-case</button>
					</div>

					{/* Cleaning Group */}
					<div className="join">
						<button className="btn btn-sm join-item" onClick={trim}>Trim</button>
						<button className="btn btn-sm join-item" onClick={removeEmptyLines}>No Empty Lines</button>
						<button className="btn btn-sm join-item" onClick={removeExtraSpaces}>Single Space</button>
					</div>

					{/* Format/Encode Group */}
					<div className="join">
						<button className="btn btn-sm join-item" onClick={formatJson}>JSON</button>
						<button className="btn btn-sm join-item" onClick={urlEncode}>URL Enc</button>
						<button className="btn btn-sm join-item" onClick={urlDecode}>URL Dec</button>
						<button className="btn btn-sm join-item" onClick={base64Encode}>B64 Enc</button>
						<button className="btn btn-sm join-item" onClick={base64Decode}>B64 Dec</button>
					</div>
				</div>
			</div>
		</div>
	);
}
