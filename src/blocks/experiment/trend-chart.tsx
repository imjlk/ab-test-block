import { useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { dailySeries, type Metric } from '../../lib/trends';
import { editorLocale } from '../../lib/runtime-label';
import type { AbTestReport } from '../../api-types';

const colors = { a: '#087566', b: '#5851ba', c: '#aa4d09' };
const width = 520;
const height = 100;

export function TrendChart( {
	report,
	days,
}: {
	report: AbTestReport;
	days: number;
} ) {
	const [ metric, setMetric ] = useState< Metric >(
		report.metric === 'conversion' ? 'conversionRate' : 'ctr'
	);
	const [ index, setIndex ] = useState< number >();
	const { dates, series } = useMemo(
		() =>
			dailySeries(
				report,
				report.intervals.map( ( row ) => row.variantKey ),
				days,
				metric
			),
		[ report, days, metric ]
	);
	const current = Math.min( index ?? days - 1, days - 1 );
	const labels = {
		ctr: __( 'CTR', 'wptypia-ab-test-block' ),
		impressions: __( 'Impressions', 'wptypia-ab-test-block' ),
		clicks: __( 'Clicks', 'wptypia-ab-test-block' ),
		conversions: __( 'Conversions', 'wptypia-ab-test-block' ),
		conversionRate: __( 'Conversion rate', 'wptypia-ab-test-block' ),
	};
	const locale = editorLocale();
	const format = ( value: number | null ) => {
		if ( value === null ) {
			return '—';
		}
		return value.toLocaleString(
			locale,
			metric === 'ctr' || metric === 'conversionRate'
				? { style: 'percent', maximumFractionDigits: 1 }
				: {}
		);
	};
	const max =
		Math.max(
			0,
			...series.flatMap( ( row ) => row.values.map( ( n ) => n ?? 0 ) )
		) || 1;
	const x = ( i: number ) =>
		days === 1 ? width / 2 : ( i * width ) / ( days - 1 );
	const y = ( n: number ) => height - ( n / max ) * height;
	const date = ( i: number ) =>
		new Date( dates[ i ] + 'T00:00:00Z' ).toLocaleDateString( locale, {
			month: 'short',
			day: 'numeric',
			timeZone: 'UTC',
		} );
	const title = __( 'Daily results (UTC)', 'wptypia-ab-test-block' );
	return (
		<div className="wp-block-abtest-block-test__trend">
			<div className="abtb-trend-controls">
				<strong>{ title }</strong>
				<div role="group" aria-label={ title }>
					{ ( Object.keys( labels ) as Metric[] )
						.filter(
							( key ) =>
								( key !== 'conversions' &&
									key !== 'conversionRate' ) ||
								report.goalKey
						)
						.map( ( key ) => (
							<button
								key={ key }
								type="button"
								aria-pressed={ key === metric }
								onClick={ () => setMetric( key ) }
							>
								{ labels[ key ] }
							</button>
						) ) }
				</div>
			</div>
			<div className="abtb-plot" dir="ltr">
				<div className="abtb-axis">
					<span>{ format( max ) }</span>
					<span>{ format( 0 ) }</span>
				</div>
				<div className="abtb-timeline">
					<svg
						viewBox="0 0 520 100"
						preserveAspectRatio="none"
						aria-hidden="true"
						focusable="false"
					>
						{ [ 0, 50, 100 ].map( ( h ) => (
							<line
								key={ h }
								x1="0"
								x2={ width }
								y1={ h }
								y2={ h }
								stroke="#cbded9"
								strokeDasharray={ h === 50 ? '3 4' : undefined }
							/>
						) ) }
						<line
							x1={ x( current ) }
							x2={ x( current ) }
							y1="0"
							y2={ height }
							stroke="#79938e"
						/>
						{ series.map( ( { key, values } ) => (
							<g key={ key } fill={ colors[ key ] }>
								<path
									fill="none"
									stroke={ colors[ key ] }
									strokeWidth="2.5"
									vectorEffect="non-scaling-stroke"
									strokeDasharray={
										{ a: undefined, b: '7 4', c: '2 3' }[
											key
										]
									}
									d={ values
										.map( ( n, i ) =>
											n === null
												? ''
												: `${
														i &&
														values[ i - 1 ] !== null
															? 'L'
															: 'M'
												  }${ x( i ) },${ y( n ) }`
										)
										.join( ' ' ) }
								/>
								{ values.map( ( n, i ) =>
									n !== null &&
									( i === current ||
										days <= 31 ||
										( ( values[ i - 1 ] ?? null ) ===
											null &&
											( values[ i + 1 ] ?? null ) ===
												null ) ) ? (
										<circle
											key={ dates[ i ] }
											cx={ x( i ) }
											cy={ y( n ) }
											r={ i === current ? 4 : 2.4 }
										/>
									) : null
								) }
							</g>
						) ) }
					</svg>
					{ days > 1 && (
						<input
							type="range"
							aria-label={ title }
							aria-valuetext={ [
								dates[ current ],
								...series.map(
									( { key, values } ) =>
										key.toUpperCase() +
										' ' +
										format( values[ current ] )
								),
							].join( ', ' ) }
							min={ 0 }
							max={ days - 1 }
							value={ current }
							onChange={ ( event ) =>
								setIndex( Number( event.target.value ) )
							}
							onPointerMove={ ( event ) => {
								if ( event.pointerType !== 'mouse' ) {
									return;
								}
								const rect =
									event.currentTarget.getBoundingClientRect();
								const fraction = Math.max(
									0,
									Math.min(
										1,
										( event.clientX - rect.left ) /
											rect.width
									)
								);
								setIndex(
									Math.round( fraction * ( days - 1 ) )
								);
							} }
						/>
					) }
					<div className="abtb-dates">
						<span>{ date( 0 ) }</span>
						{ days > 1 && <span>{ date( days - 1 ) }</span> }
					</div>
				</div>
			</div>
			<div className="abtb-trend-key" aria-live="polite">
				<time dateTime={ dates[ current ] }>{ date( current ) }</time>
				{ series.map( ( { key, values } ) => (
					<strong key={ key } style={ { color: colors[ key ] } }>
						<bdi>
							{ key.toUpperCase() }{ ' ' }
							{ format( values[ current ] ) }
						</bdi>
					</strong>
				) ) }
			</div>
			<details>
				<summary>
					{ __( 'Daily data', 'wptypia-ab-test-block' ) }
				</summary>
				<div className="abtb-daily-scroll">
					<table aria-label={ title }>
						<thead>
							<tr>
								<th scope="col">{ labels[ metric ] }</th>
								{ series.map( ( row ) => (
									<th scope="col" key={ row.key }>
										{ row.key.toUpperCase() }
									</th>
								) ) }
							</tr>
						</thead>
						<tbody>
							{ dates.map( ( day, i ) => (
								<tr key={ day }>
									<th scope="row">{ day }</th>
									{ series.map( ( row ) => (
										<td key={ row.key }>
											{ format( row.values[ i ] ) }
										</td>
									) ) }
								</tr>
							) ) }
						</tbody>
					</table>
				</div>
			</details>
		</div>
	);
}
