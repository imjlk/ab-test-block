import type { ExperimentRun } from '../api-types';

export function reportRate( n: number, total: number ) {
	return total > 0 && n <= total ? n / total : undefined;
}

// Quote every column. Treat user-controlled spreadsheet formulae as text.
export function csvCell( value: string | number | undefined ) {
	const raw = String( value ?? '' );
	const safe = /^[\s\p{Cf}]*[=+@-]/u.test( raw ) ? "'" + raw : raw;
	return '"' + safe.replace( /"/g, '""' ) + '"';
}

export function reportCsv( rows: ExperimentRun[] ) {
	const products = rows.some( ( row ) => !! row.productId );
	const currencies = Array.from(
		new Set(
			rows.flatMap( ( row ) =>
				( row.sales ?? [] ).map( ( item ) => item.currency )
			)
		)
	).sort();
	const fields = [
		'post_id',
		'post',
		'experiment_id',
		'label',
		'instance',
		'status',
		'start_utc',
		'end_utc',
		'archived_utc',
		'winner',
		'winner_metric',
		'device',
		'login',
		'utm_source',
		'referring_domain',
		'goal',
		'variant',
		'impressions',
		'clicks',
		'ctr',
		'conversions',
		'conversion_rate',
		...( products ? [ 'product_id' ] : [] ),
		...currencies.flatMap( ( currency ) => [
			'paid_orders_' + currency,
			'purchase_rate_' + currency,
			'net_sales_' + currency,
		] ),
	];
	const records = rows.flatMap( ( row ) =>
		row.variants.map( ( item ) => [
			row.postId,
			row.title,
			row.experimentId,
			row.experimentLabel,
			row.blockInstanceId,
			row.status,
			row.startUTC,
			row.endUTC,
			row.archivedAt
				? new Date( row.archivedAt * 1000 ).toISOString()
				: '',
			row.winner,
			row.metric ?? 'ctr',
			row.deviceTarget ?? 'all',
			row.loginTarget ?? 'all',
			row.utmSource ?? '',
			row.referrerHost ?? '',
			row.goalKey,
			item.variant,
			item.impressions,
			item.clicks,
			reportRate( item.clicks, item.impressions ),
			row.goalKey ? item.conversions : '',
			row.goalKey
				? reportRate( item.conversions, item.impressions )
				: undefined,
			...( products ? [ row.productId ?? '' ] : [] ),
			...currencies.flatMap( ( currency ) => {
				if ( ! row.productId || ! row.sales ) {
					return [ undefined, undefined, undefined ];
				}
				const sale = row.sales.find(
					( entry ) =>
						entry.currency === currency &&
						entry.variant === item.variant
				);
				const count = sale?.orders ?? 0;
				return [
					count,
					reportRate( count, item.impressions ),
					sale?.revenue ?? 0,
				];
			} ),
		] )
	);
	return (
		'\uFEFF' +
		[ fields, ...records ]
			.map( ( record ) => record.map( csvCell ).join( ',' ) )
			.join( '\r\n' ) +
		'\r\n'
	);
}
