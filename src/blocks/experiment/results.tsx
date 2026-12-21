import { __, _n, sprintf } from '@wordpress/i18n';
import { SalesTable } from './sales';
import { reportRate } from '../../lib/export';
import { relativeLift } from '../../lib/trends';
import { TrendChart } from './trend-chart';
import type {
	AbTestBlockReevaluateResponse,
	AbTestBlockStatsResponse,
	AbTestReport,
} from '../../api-types';
import { getVariantKeys, sanitizeWinnerSnapshot } from '../../lib/experiment';
import {
	editorLocale,
	getAssignmentSourceLabel,
} from '../../lib/runtime-label';
import type {
	AbTestExperimentAttributes,
	AutomaticMetric,
	AssignmentSource,
	AbTestStatsResponse,
	AbTestStatsScopeSnapshot,
	AbTestWinnerEvaluationSnapshot,
	FrontRenderMode,
	VariantCount,
	VariantKey,
	WinnerReasonCode,
	WinnerMode,
} from '../../types';
import type { EditorPreviewMode } from './editor-ui-store';
import type {
	WinnerPreviewState,
	WinnerThresholdProgress,
} from './editor-types';

function formatWeightSummary(
	weights: AbTestExperimentAttributes[ 'weights' ],
	variantCount: VariantCount
) {
	return getVariantKeys( variantCount )
		.map(
			( key ) =>
				`${ key.toUpperCase() } ${ String( weights[ key ] ?? 0 ) }%`
		)
		.join( ' / ' );
}

export function getLatestStatsUpdatedAt( stats?: AbTestStatsResponse ) {
	return Math.max(
		Number( stats?.instance.updatedAt ?? 0 ),
		Number( stats?.experiment.updatedAt ?? 0 )
	);
}

export function getWinnerPreviewState(
	attributes: AbTestExperimentAttributes,
	storedWinnerEvaluation: AbTestWinnerEvaluationSnapshot
): WinnerPreviewState {
	if ( attributes.winnerMode === 'manual' && attributes.manualWinner ) {
		return {
			reasonCode: 'manual',
			source: 'manual-winner',
			status: 'manual',
			variant: attributes.manualWinner,
		};
	}

	if (
		attributes.winnerMode === 'automatic' &&
		storedWinnerEvaluation.metric === attributes.automaticMetric
	) {
		if (
			attributes.lockWinnerAfterSelection &&
			storedWinnerEvaluation.status === 'winner-locked' &&
			storedWinnerEvaluation.winner
		) {
			return {
				reasonCode: 'locked',
				source: 'automatic-winner-locked',
				status: storedWinnerEvaluation.status,
				variant: storedWinnerEvaluation.winner,
			};
		}

		if (
			storedWinnerEvaluation.status === 'candidate' &&
			storedWinnerEvaluation.winner
		) {
			return {
				reasonCode: 'candidate',
				source: 'automatic-candidate',
				status: storedWinnerEvaluation.status,
				variant: storedWinnerEvaluation.winner,
			};
		}

		return {
			reasonCode: storedWinnerEvaluation.reasonCode,
			source: 'no-winner',
			status: 'no-winner',
		};
	}

	if ( attributes.winnerMode === 'off' ) {
		return {
			reasonCode: 'off',
			source: 'off',
			status: 'off',
		};
	}

	return {
		reasonCode: 'insufficient-data',
		source: 'no-winner',
		status: 'no-winner',
	};
}

export function getPreviewSummary(
	attributes: AbTestExperimentAttributes,
	previewMode: EditorPreviewMode,
	activeVariantKey: VariantKey,
	winnerPreviewState: WinnerPreviewState
) {
	if ( previewMode !== 'winner' ) {
		return sprintf(
			/* translators: 1: active variant key, 2: weight summary */
			__(
				'Editing Variant %1$s in traffic mode. Delivery: %2$s.',
				'wptypia-ab-test-block'
			),
			activeVariantKey.toUpperCase(),
			formatWeightSummary( attributes.weights, attributes.variantCount )
		);
	}

	if ( winnerPreviewState.variant ) {
		return sprintf(
			/* translators: %s: variant key */
			__(
				'Winner preview is showing Variant %s.',
				'wptypia-ab-test-block'
			),
			winnerPreviewState.variant.toUpperCase()
		);
	}

	return sprintf(
		/* translators: %s: winner reason summary */
		__( 'Winner preview is enabled, but %s.', 'wptypia-ab-test-block' ),
		getWinnerReasonText(
			winnerPreviewState.reasonCode,
			attributes.automaticMetric
		).toLowerCase()
	);
}

export function getAssignmentPreviewText(
	previewMode: EditorPreviewMode,
	activeVariantKey: VariantKey,
	winnerPreviewState: WinnerPreviewState,
	metric: AutomaticMetric = 'ctr'
) {
	if ( previewMode === 'winner' && winnerPreviewState.variant ) {
		let previewSource: string = __(
			'automatic winner candidate',
			'wptypia-ab-test-block'
		);

		if ( winnerPreviewState.source === 'manual-winner' ) {
			previewSource = __( 'manual winner', 'wptypia-ab-test-block' );
		} else if ( winnerPreviewState.source === 'automatic-winner-locked' ) {
			previewSource = __(
				'locked automatic winner',
				'wptypia-ab-test-block'
			);
		}

		return sprintf(
			/* translators: 1: variant key, 2: preview source */
			__( 'Previewing Variant %1$s from %2$s.', 'wptypia-ab-test-block' ),
			winnerPreviewState.variant.toUpperCase(),
			previewSource
		);
	}

	if ( previewMode === 'winner' ) {
		return sprintf(
			/* translators: %s: winner reason summary */
			__( 'Winner preview is active. %s.', 'wptypia-ab-test-block' ),
			getWinnerReasonText( winnerPreviewState.reasonCode, metric )
		);
	}

	return sprintf(
		/* translators: %s: variant key */
		__( 'Previewing Variant %s in traffic mode.', 'wptypia-ab-test-block' ),
		activeVariantKey.toUpperCase()
	);
}

export function getWinnerStateText(
	attributes: AbTestExperimentAttributes,
	winnerPreviewState: WinnerPreviewState
) {
	if (
		winnerPreviewState.status === 'manual' &&
		winnerPreviewState.variant
	) {
		return sprintf(
			/* translators: %s: variant key */
			__(
				'Manual winner is in use: Variant %s',
				'wptypia-ab-test-block'
			),
			winnerPreviewState.variant.toUpperCase()
		);
	}

	if (
		winnerPreviewState.status === 'winner-locked' &&
		winnerPreviewState.variant
	) {
		return sprintf(
			/* translators: %s: variant key */
			__( 'Winner locked to Variant %s', 'wptypia-ab-test-block' ),
			winnerPreviewState.variant.toUpperCase()
		);
	}

	if (
		winnerPreviewState.status === 'candidate' &&
		winnerPreviewState.variant
	) {
		return sprintf(
			/* translators: %s: variant key */
			__(
				'Automatic winner candidate: Variant %s',
				'wptypia-ab-test-block'
			),
			winnerPreviewState.variant.toUpperCase()
		);
	}

	if (
		winnerPreviewState.status === 'off' ||
		attributes.winnerMode === 'off'
	) {
		return __( 'Automatic winner is off', 'wptypia-ab-test-block' );
	}

	return getWinnerReasonText(
		winnerPreviewState.reasonCode,
		attributes.automaticMetric
	);
}

export function getAssignmentSourceText(
	attributes: AbTestExperimentAttributes,
	previewMode: EditorPreviewMode,
	winnerPreviewState: WinnerPreviewState
) {
	if ( previewMode === 'winner' ) {
		if ( winnerPreviewState.source === 'manual-winner' ) {
			return __( 'Manual winner preview', 'wptypia-ab-test-block' );
		}

		if ( winnerPreviewState.source === 'automatic-winner-locked' ) {
			return __( 'Locked automatic winner', 'wptypia-ab-test-block' );
		}

		if ( winnerPreviewState.source === 'automatic-candidate' ) {
			return __( 'Automatic winner candidate', 'wptypia-ab-test-block' );
		}

		return getWinnerReasonText(
			winnerPreviewState.reasonCode,
			attributes.automaticMetric
		);
	}

	if ( ! attributes.stickyAssignment ) {
		return getAssignmentSourceLabel( 'weighted-random' );
	}

	if ( attributes.stickyScope === 'experiment' ) {
		return __(
			'Sticky assignment for this experiment',
			'wptypia-ab-test-block'
		);
	}

	return __( 'Sticky assignment for this block', 'wptypia-ab-test-block' );
}

function getWinnerReasonText(
	reasonCode: WinnerReasonCode,
	metric: AutomaticMetric = 'ctr'
) {
	if ( reasonCode === 'allocation' ) {
		return __(
			'Traffic split mismatch. New automatic decisions are on hold.',
			'wptypia-ab-test-block'
		);
	}
	if ( metric === 'conversion' ) {
		if ( reasonCode === 'overlap' ) {
			return __(
				'Conversion rate intervals overlap. Keep testing.',
				'wptypia-ab-test-block'
			);
		}
		if ( reasonCode === 'invalid-data' ) {
			return __(
				'Conversions exceed impressions. Check tracking.',
				'wptypia-ab-test-block'
			);
		}
		if ( reasonCode === 'tie' ) {
			return __( 'Conversion rates are tied.', 'wptypia-ab-test-block' );
		}
	}
	switch ( reasonCode ) {
		case 'off':
			return __( 'Automatic winner is off', 'wptypia-ab-test-block' );
		case 'manual':
			return __( 'Manual winner is in use', 'wptypia-ab-test-block' );
		case 'locked':
			return __(
				'A locked winner is already set',
				'wptypia-ab-test-block'
			);
		case 'candidate':
			return __(
				'An automatic winner candidate is ready',
				'wptypia-ab-test-block'
			);
		case 'minimum-days':
			return __( 'More active days needed', 'wptypia-ab-test-block' );
		case 'overlap':
			return __(
				'CTR intervals overlap. Keep testing.',
				'wptypia-ab-test-block'
			);
		case 'invalid-data':
			return __(
				'Clicks exceed impressions. Check tracking before deciding.',
				'wptypia-ab-test-block'
			);
		case 'thresholds-not-met':
			return __(
				'No winner yet: minimum data not met',
				'wptypia-ab-test-block'
			);
		case 'tie':
			return __( 'No winner yet: tied CTR', 'wptypia-ab-test-block' );
		case 'insufficient-data':
		default:
			return __(
				'No winner yet: not enough data',
				'wptypia-ab-test-block'
			);
	}
}

export function getWinnerModeText( winnerMode: WinnerMode ) {
	switch ( winnerMode ) {
		case 'manual':
			return __( 'Manual', 'wptypia-ab-test-block' );
		case 'automatic':
			return __( 'Automatic', 'wptypia-ab-test-block' );
		case 'off':
		default:
			return __( 'Off', 'wptypia-ab-test-block' );
	}
}

export function getCurrentWinnerSummary(
	attributes: AbTestExperimentAttributes,
	winnerPreviewState: WinnerPreviewState
) {
	if ( attributes.winnerMode === 'manual' && attributes.manualWinner ) {
		return sprintf(
			/* translators: %s: variant key */
			__( 'Variant %s', 'wptypia-ab-test-block' ),
			attributes.manualWinner.toUpperCase()
		);
	}

	if ( winnerPreviewState.variant ) {
		return sprintf(
			/* translators: %s: variant key */
			__( 'Variant %s', 'wptypia-ab-test-block' ),
			winnerPreviewState.variant.toUpperCase()
		);
	}

	return __( 'None yet', 'wptypia-ab-test-block' );
}

export function formatOptionalTimestamp( value?: number ) {
	return value
		? new Date( value * 1000 ).toLocaleString( editorLocale() )
		: __( 'Not reevaluated yet', 'wptypia-ab-test-block' );
}

function conversionTotal( report: AbTestReport | undefined, key: VariantKey ) {
	return (
		report?.daily.reduce(
			( sum, day ) =>
				sum + ( day.variantKey === key ? day.conversions ?? 0 : 0 ),
			0
		) ?? 0
	);
}

export function getWinnerThresholdProgress(
	variantKeys: VariantKey[],
	instanceStats: AbTestStatsScopeSnapshot | undefined,
	winnerEvaluation: AbTestWinnerEvaluationSnapshot,
	minimumImpressionsPerVariant: number,
	minimumSuccesses: number,
	minimumActiveDays: number,
	report?: AbTestReport,
	useConversions = false
) {
	const rows = instanceStats?.variants?.length
		? instanceStats.variants
		: winnerEvaluation.variants;
	const progressByVariant = new Map(
		rows.map( ( row ) => [ row.variantKey, row ] )
	);

	return variantKeys.map( ( variantKey ): WinnerThresholdProgress => {
		const row = progressByVariant.get( variantKey );

		const successes = useConversions
			? conversionTotal( report, variantKey )
			: row?.clicks ?? 0;
		const rate = reportRate( successes, row?.impressions ?? 0 );
		return {
			successes,
			rate: rate ?? null,
			eligible:
				Number( row?.impressions ?? 0 ) >=
					Math.max( 1, minimumImpressionsPerVariant ) &&
				successes >= minimumSuccesses &&
				rate !== undefined &&
				( report?.intervals.find(
					( item ) => item.variantKey === variantKey
				)?.activeDays ?? 0 ) >= minimumActiveDays,
			impressions: Number( row?.impressions ?? 0 ),
			variantKey,
		};
	} );
}

export function createWinnerSnapshotFromReevaluateResponse(
	response: AbTestBlockReevaluateResponse,
	variantCount: VariantCount,
	windowDays: number
) {
	return sanitizeWinnerSnapshot(
		{
			evaluatedAt: response.evaluatedAt,
			lockedAt: response.lockedAt,
			metric: response.metric,
			reasonCode: response.reasonCode,
			status: response.status,
			variants: response.variants.map( ( variant ) => ( {
				clicks: variant.clicks,
				ctr: variant.ctr,
				impressions: variant.impressions,
				variantKey: variant.variant,
			} ) ),
			winner: response.winner,
			windowDays,
		},
		variantCount
	);
}

export function getStickyBehaviorText(
	attributes: AbTestExperimentAttributes
) {
	if ( ! attributes.stickyAssignment ) {
		return String(
			__( 'Recalculate on each page load', 'wptypia-ab-test-block' )
		);
	}

	if ( attributes.stickyScope === 'experiment' ) {
		return String(
			__( 'Remember across this experiment', 'wptypia-ab-test-block' )
		);
	}

	return String( __( 'Remember for this block', 'wptypia-ab-test-block' ) );
}

export function getFrontEndOutputText( frontRenderMode: FrontRenderMode ) {
	if ( frontRenderMode === 'cache' ) {
		return __( 'Shared page cache', 'wptypia-ab-test-block' );
	}
	if ( frontRenderMode === 'css-hide' ) {
		return __( 'Keep all variants in HTML', 'wptypia-ab-test-block' );
	}

	return __( 'Only render chosen variant', 'wptypia-ab-test-block' );
}

export function getRuntimeLabelSource(
	attributes: AbTestExperimentAttributes,
	previewMode: EditorPreviewMode,
	winnerPreviewState: WinnerPreviewState
): AssignmentSource | undefined {
	if ( previewMode === 'winner' ) {
		if ( winnerPreviewState.source === 'manual-winner' ) {
			return 'manual-winner';
		}

		if ( winnerPreviewState.source === 'automatic-winner-locked' ) {
			return 'locked-winner';
		}

		if ( winnerPreviewState.source === 'automatic-candidate' ) {
			return 'automatic-winner';
		}

		return undefined;
	}

	if ( ! attributes.stickyAssignment ) {
		return 'weighted-random';
	}

	return 'sticky';
}

export function renderStatsCard(
	title: string,
	snapshot: AbTestStatsScopeSnapshot
) {
	return (
		<div className="wp-block-abtest-block-test__debug-section">
			<h4 className="wp-block-abtest-block-test__debug-section-title">
				{ title }
			</h4>
			<div className="wp-block-abtest-block-test__stats-card">
				<div className="wp-block-abtest-block-test__stats-head">
					<p className="wp-block-abtest-block-test__stats-meta">
						{ snapshot.updatedAt
							? sprintf(
									/* translators: %s: date and time */
									__( 'Updated %s', 'wptypia-ab-test-block' ),
									new Date(
										snapshot.updatedAt * 1000
									).toLocaleString( editorLocale() )
							  )
							: __(
									'No saved events yet',
									'wptypia-ab-test-block'
							  ) }
					</p>
					{ typeof snapshot.postCount === 'number' &&
						typeof snapshot.blockInstanceCount === 'number' && (
							<p className="wp-block-abtest-block-test__stats-meta">
								{ sprintf(
									/* translators: 1: post count, 2: block instance count */
									__(
										'%1$d posts · %2$d block instances',
										'wptypia-ab-test-block'
									),
									snapshot.postCount,
									snapshot.blockInstanceCount
								) }
							</p>
						) }
				</div>
				<div className="wp-block-abtest-block-test__stats-rows">
					{ snapshot.variants.map( ( variant ) => (
						<div
							key={ variant.variantKey }
							className="wp-block-abtest-block-test__stats-row"
						>
							<span className="wp-block-abtest-block-test__stats-key">
								{ sprintf(
									/* translators: %s: variant key */
									__( 'Variant %s', 'wptypia-ab-test-block' ),
									variant.variantKey.toUpperCase()
								) }
							</span>
							<span className="wp-block-abtest-block-test__stats-value">
								{ sprintf(
									/* translators: 1: impression count, 2: click count, 3: ctr percentage */
									__(
										'%1$d impressions · %2$d clicks · %3$s CTR',
										'wptypia-ab-test-block'
									),
									variant.impressions,
									variant.clicks,
									formatCtrPercentage( variant.ctr )
								) }
							</span>
						</div>
					) ) }
				</div>
			</div>
		</div>
	);
}

export function formatCtrPercentage( value: number | null | undefined ) {
	if ( typeof value !== 'number' || value > 1 ) {
		return '—';
	}
	return value.toLocaleString( editorLocale(), {
		style: 'percent',
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
	} );
}

export function ResultsTable( {
	stats,
	days,
	status,
	tracking,
	error,
	loading,
	refresh,
}: {
	stats?: AbTestBlockStatsResponse;
	tracking: boolean;
	days: number;
	status: string;
	error?: string;
	loading: boolean;
	refresh: () => void;
} ) {
	const report = stats?.report;
	const conversion = report?.metric === 'conversion';
	const rows = ( stats?.instance.variants ?? [] ).map( ( row ) => {
		const conversions = conversionTotal( report, row.variantKey );
		const successes = conversion ? conversions : row.clicks;
		const secondary = conversion ? row.clicks : conversions;
		return {
			...row,
			successes,
			secondary,
			rate: reportRate( successes, row.impressions ),
		};
	} );
	let evidence = report
		? getWinnerReasonText( report.reasonCode, report.metric )
		: '';
	if ( ! tracking ) {
		evidence = __( 'Check the block settings.', 'wptypia-ab-test-block' );
	} else if ( report?.candidate ) {
		evidence = sprintf(
			/* translators: %s: variant key */
			__(
				'Automatic winner candidate: Variant %s',
				'wptypia-ab-test-block'
			),
			report.candidate.toUpperCase()
		);
	}
	const base = rows.find( ( row ) => row.variantKey === 'a' )?.rate;
	const formatLift = ( rate?: number ) => {
		const ratio = relativeLift( base, rate );
		return ratio === undefined
			? '—'
			: ratio.toLocaleString( editorLocale(), {
					style: 'percent',
					signDisplay: 'exceptZero',
					maximumFractionDigits: 1,
			  } );
	};
	const best = Math.max( 0, ...rows.map( ( row ) => row.rate ?? 0 ) );
	return (
		<div
			className="wp-block-abtest-block-test__results"
			aria-busy={ loading }
		>
			<div className="wp-block-abtest-block-test__results-heading">
				<strong>
					{ sprintf(
						/* translators: %d is the number of days in the reporting window. */
						_n(
							'Last %d day',
							'Last %d days',
							days,
							'wptypia-ab-test-block'
						),
						days
					) }
				</strong>
				<button type="button" disabled={ loading } onClick={ refresh }>
					{ loading
						? __( 'Refreshing…', 'wptypia-ab-test-block' )
						: __( 'Refresh results', 'wptypia-ab-test-block' ) }
				</button>
			</div>
			{ !! rows.length && (
				<table>
					<thead>
						<tr>
							<th scope="col">
								{ __( 'Variant', 'wptypia-ab-test-block' ) }
							</th>
							<th scope="col">
								{ __( 'Impressions', 'wptypia-ab-test-block' ) }
							</th>
							<th scope="col">
								{ conversion
									? __(
											'Conversions',
											'wptypia-ab-test-block'
									  )
									: __( 'Clicks', 'wptypia-ab-test-block' ) }
							</th>
							<th scope="col">
								{ conversion ? (
									__(
										'Conversion rate',
										'wptypia-ab-test-block'
									)
								) : (
									<abbr
										title={ __(
											'Click-through rate',
											'wptypia-ab-test-block'
										) }
									>
										{ __( 'CTR', 'wptypia-ab-test-block' ) }
									</abbr>
								) }
							</th>
							<th scope="col">
								{ __( 'Lift vs A', 'wptypia-ab-test-block' ) }
							</th>
						</tr>
					</thead>
					<tbody>
						{ rows.map( ( row ) => {
							const interval = report?.intervals.find(
								( item ) => item.variantKey === row.variantKey
							);
							return (
								<tr key={ row.variantKey }>
									<th scope="row">
										{ row.variantKey.toUpperCase() }
									</th>
									<td>
										{ row.impressions.toLocaleString(
											editorLocale()
										) }
									</td>
									<td>
										{ row.successes.toLocaleString(
											editorLocale()
										) }
									</td>
									<td>
										<span className="wp-block-abtest-block-test__rate">
											<span
												style={ {
													width: `${
														best
															? ( ( row.rate ??
																	0 ) /
																	best ) *
															  100
															: 0
													}%`,
												} }
											/>
										</span>
										<span>
											{ row.impressions
												? formatCtrPercentage(
														row.rate
												  )
												: '—' }
										</span>
										{ interval?.lower !== undefined &&
											interval?.upper !== undefined && (
												<small className="abtb-bounds">
													<bdi>
														{ formatCtrPercentage(
															interval.lower
														) }{ ' ' }
														–{ ' ' }
														{ formatCtrPercentage(
															interval.upper
														) }
													</bdi>
												</small>
											) }
									</td>
									<td>
										{ row.variantKey === 'a' ||
										! row.impressions
											? '—'
											: formatLift( row.rate ) }
									</td>
								</tr>
							);
						} ) }
					</tbody>
				</table>
			) }
			{ report?.goalKey && ! error && (
				<table>
					<caption>
						{ __( 'Conversion goal', 'wptypia-ab-test-block' ) } ·{ ' ' }
						<bdi>{ report.goalKey }</bdi>
					</caption>
					<thead>
						<tr>
							<th scope="col">
								{ __( 'Variant', 'wptypia-ab-test-block' ) }
							</th>
							<th scope="col">
								{ conversion
									? __( 'Clicks', 'wptypia-ab-test-block' )
									: __(
											'Conversions',
											'wptypia-ab-test-block'
									  ) }
							</th>
							<th scope="col">
								{ conversion
									? __( 'CTR', 'wptypia-ab-test-block' )
									: __(
											'Conversion rate',
											'wptypia-ab-test-block'
									  ) }
							</th>
						</tr>
					</thead>
					<tbody>
						{ rows.map( ( row ) => {
							const count = row.secondary;
							const secondaryRate = reportRate(
								count,
								row.impressions
							);
							return (
								<tr key={ row.variantKey }>
									<th scope="row">
										{ row.variantKey.toUpperCase() }
									</th>
									<td>
										{ count.toLocaleString(
											editorLocale()
										) }
									</td>
									<td>
										{ secondaryRate !== undefined
											? formatCtrPercentage(
													secondaryRate
											  )
											: '—' }
									</td>
								</tr>
							);
						} ) }
					</tbody>
				</table>
			) }
			{ report && ! error && (
				<SalesTable
					productId={ report.productId }
					sales={ report.sales }
					variants={ rows.map( ( row ) => ( {
						variant: row.variantKey,
						impressions: row.impressions,
					} ) ) }
				/>
			) }
			{ report && stats?.instance.updatedAt && ! error && (
				<>
					{ report.allocation && (
						<details
							className="abtb-allocation"
							open={ report.allocation.status === 'mismatch' }
						>
							<summary>
								{ __(
									'Traffic check (SRM)',
									'wptypia-ab-test-block'
								) }{ ' ' }
								·{ ' ' }
								{ report.allocation.status === 'pending' ? (
									__(
										'Collecting data',
										'wptypia-ab-test-block'
									)
								) : (
									<>
										{ report.allocation.status ===
										'balanced'
											? __(
													'No mismatch detected',
													'wptypia-ab-test-block'
											  )
											: __(
													'Traffic split mismatch. New automatic decisions are on hold.',
													'wptypia-ab-test-block'
											  ) }
									</>
								) }
							</summary>
							<table>
								<caption>
									{ __(
										'New random impressions only',
										'wptypia-ab-test-block'
									) }
								</caption>
								<thead>
									<tr>
										<th scope="col">
											{ __(
												'Variant',
												'wptypia-ab-test-block'
											) }
										</th>
										<th scope="col">
											{ __(
												'Expected',
												'wptypia-ab-test-block'
											) }
										</th>
										<th scope="col">
											{ __(
												'Observed',
												'wptypia-ab-test-block'
											) }
										</th>
									</tr>
								</thead>
								<tbody>
									{ report.allocation.samples.map(
										( sample ) => (
											<tr key={ sample.variant }>
												<th scope="row">
													{ sample.variant.toUpperCase() }
												</th>
												<td>
													{ sample.expected.toLocaleString(
														editorLocale()
													) }
												</td>
												<td>
													{ sample.observed.toLocaleString(
														editorLocale()
													) }
												</td>
											</tr>
										)
									) }
								</tbody>
							</table>
						</details>
					) }
					<div className="abtb-evidence">
						<strong>{ evidence }</strong>
						<span>
							{ __( 'Active days', 'wptypia-ab-test-block' ) }{ ' ' }
							<bdi>
								≥{ ' ' }
								{ report.minimumActiveDays.toLocaleString(
									editorLocale()
								) }
							</bdi>{ ' ' }
							·{ ' ' }
							{ report.intervals.map( ( item ) => (
								<bdi key={ item.variantKey }>
									{ item.variantKey.toUpperCase() }{ ' ' }
									{ item.activeDays.toLocaleString(
										editorLocale()
									) }
								</bdi>
							) ) }
						</span>
					</div>
					<details className="abtb-interval-help">
						<summary>
							{ conversion
								? __(
										'Conversion rate intervals (95%)',
										'wptypia-ab-test-block'
								  )
								: __(
										'95% CTR intervals',
										'wptypia-ab-test-block'
								  ) }
						</summary>
						<p>
							{ __(
								'Approximate Wilson ranges adjusted for all variants in this report. Repeat visits and repeated checks can affect reliability.',
								'wptypia-ab-test-block'
							) }
						</p>
					</details>
					<TrendChart
						key={ [
							report.through,
							days,
							report.metric,
							report.goalKey,
						].join( '-' ) }
						report={ report }
						days={ days }
					/>
				</>
			) }
			{ ( error ||
				! report ||
				! stats?.instance.updatedAt ||
				status !== evidence ) && (
				<p role="status">
					{ error ||
						( stats?.instance.updatedAt
							? status
							: __(
									'Publish the page to collect results. Preview links are excluded.',
									'wptypia-ab-test-block'
							  ) ) }
				</p>
			) }
		</div>
	);
}
