import type { AbTestExperimentAttributes as Config } from '../types';

type Rules = Pick<
	Config,
	| 'weights'
	| 'variantCount'
	| 'minimumActiveDays'
	| 'minimumImpressionsPerVariant'
	| 'minimumClicksPerVariant'
	| 'minimumConversionsPerVariant'
	| 'automaticMetric'
	| 'evaluationWindowDays'
	| 'startUTC'
	| 'endUTC'
>;

// Fixed-horizon planning for two independent proportions. Pooled variance
// under H0, unpooled under H1. Compare each alternative with A, splitting
// two-sided alpha .05 between comparisons. This is not a stopping rule.
export function planSample(
	rules: Rules,
	from: number,
	to: number,
	daily: number,
	now = Date.now()
) {
	const p = from / 100;
	const q = to / 100;
	const w = rules.weights;
	const shares = [ w.a, w.b, w.c ?? 0 ]
		.slice( 0, rules.variantCount )
		.map( ( n ) => n / 100 );
	if (
		! ( p > 0 && p < 1 && q > 0 && q < 1 && q !== p ) ||
		! Number.isSafeInteger( daily ) ||
		daily < 1 ||
		shares.some( ( n ) => n <= 0 ) ||
		Math.abs( shares.reduce( ( a, b ) => a + b, 0 ) - 1 ) > 1e-8
	) {
		return;
	}
	const z = rules.variantCount === 3 ? 2.24140273 : 1.95996398;
	const minimum =
		rules.automaticMetric === 'conversion'
			? rules.minimumConversionsPerVariant
			: rules.minimumClicksPerVariant;
	const a = shares[ 0 ];
	const power = shares.slice( 1 ).map( ( b ) => {
		const pooled = ( p * a + q * b ) / ( a + b );
		const nullSE = Math.sqrt( pooled * ( 1 - pooled ) * ( 1 / a + 1 / b ) );
		const altSE = Math.sqrt(
			( p * ( 1 - p ) ) / a + ( q * ( 1 - q ) ) / b
		);
		return ( ( z * nullSE + 0.84162123 * altSE ) / ( p - q ) ) ** 2;
	} );
	const constraints = shares.map(
		( s, i ) =>
			Math.max(
				rules.minimumImpressionsPerVariant,
				minimum / ( i ? q : p )
			) / s
	);
	const target = Math.ceil( Math.max( ...power, ...constraints ) );
	const counts = shares.map( ( s ) => Math.ceil( target * s ) );
	const total = counts.reduce( ( sum, n ) => sum + n, 0 );
	const days = Math.max(
		rules.minimumActiveDays,
		Math.ceil( total / daily )
	);
	const start = Math.max(
		now,
		rules.startUTC ? Date.parse( rules.startUTC + ':00Z' ) : now
	);
	const end = start + days * 86400000;
	if (
		! Number.isSafeInteger( total ) ||
		! Number.isFinite( end ) ||
		end > 253402300799999
	) {
		return;
	}
	return {
		total,
		counts,
		days,
		end,
		tooLong:
			days > rules.evaluationWindowDays ||
			!! ( rules.endUTC && end > Date.parse( rules.endUTC + ':00Z' ) ),
	};
}

export function referringHost( input: string ) {
	const value = input.trim();
	if ( ! value ) {
		return '';
	}
	try {
		const url = new URL(
			value.includes( '://' ) ? value : 'https://' + value
		);
		return [ 'http:', 'https:' ].includes( url.protocol ) &&
			url.hostname.length <= 253
			? url.hostname
			: undefined;
	} catch {
		return undefined;
	}
}

export function excludedBy(
	config: Pick<
		Config,
		'deviceTarget' | 'loginTarget' | 'utmSource' | 'referrerHost'
	>,
	device: string,
	login: string,
	source: string,
	referrer: string
) {
	return {
		device: config.deviceTarget !== 'all' && config.deviceTarget !== device,
		login: config.loginTarget !== 'all' && config.loginTarget !== login,
		source:
			!! config.utmSource &&
			config.utmSource !== source.trim().toLowerCase(),
		host:
			!! config.referrerHost &&
			config.referrerHost !== referringHost( referrer ),
	};
}
