import type { AbTestReport } from '../api-types';
import type { VariantKey } from '../types';

export type Metric =
	| 'ctr'
	| 'clicks'
	| 'impressions'
	| 'conversions'
	| 'conversionRate';

// Use the server's UTC day. No observations means a gap in a rate series,
// whereas a day with impressions and no clicks is a real zero.
export function dailySeries(
	report: AbTestReport,
	keys: VariantKey[],
	days: number,
	metric: Metric
) {
	const end = Date.parse( report.through + 'T00:00:00Z' );
	const dates = Array.from( { length: days }, ( _, i ) =>
		new Date( end - ( days - 1 - i ) * 86400000 )
			.toISOString()
			.slice( 0, 10 )
	);
	const rows = new Map(
		report.daily.map( ( row ) => [ row.date + row.variantKey, row ] )
	);
	const series = keys.map( ( key ) => {
		const values = dates.map( ( date ) => {
			const row = rows.get( date + key );
			if ( metric === 'conversionRate' ) {
				const count = row?.conversions ?? 0;
				return row?.impressions && count <= row.impressions
					? count / row.impressions
					: null;
			}
			if ( metric !== 'ctr' ) {
				return row?.[ metric ] ?? 0;
			}
			return row && row.impressions > 0 && row.clicks <= row.impressions
				? row.clicks / row.impressions
				: null;
		} );
		return { key, values };
	} );
	return { dates, series };
}

export function relativeLift( base?: number, rate?: number ) {
	return base && rate !== undefined ? ( rate - base ) / base : undefined;
}
