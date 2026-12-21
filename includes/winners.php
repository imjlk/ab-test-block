<?php
/**
 * Winner state and click-through rate evaluation.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function ab_test_block_get_default_winner_state( $window_days = 14 ) {
	return array(
		'evaluatedAt' => null,
		'lockedAt'    => null,
		'metric'      => 'ctr',
		'reasonCode'  => 'insufficient-data',
		'status'      => 'no-winner',
		'variants'    => array(),
		'windowDays'  => (int) $window_days,
		'winner'      => null,
	);
}

function ab_test_block_prepare_winner_state_for_context( $state, $variant_count, $window_days = 14 ) {
	$normalized = ab_test_block_sanitize_winner_state( $state, $variant_count, $window_days );

	if ( empty( $normalized['evaluatedAt'] ) ) {
		unset( $normalized['evaluatedAt'] );
	}

	if ( empty( $normalized['lockedAt'] ) ) {
		unset( $normalized['lockedAt'] );
	}

	if ( empty( $normalized['winner'] ) ) {
		unset( $normalized['winner'] );
	}

	return $normalized;
}

function ab_test_block_sanitize_winner_state( $state, $variant_count, $window_days = 14 ) {
	$state      = is_array( $state ) ? $state : array();
	$defaults   = ab_test_block_get_default_winner_state( $window_days );
	$variantMap = array_flip( ab_test_block_variant_keys( $variant_count ) );
	$status     = isset( $state['status'] ) && in_array( $state['status'], array( 'candidate', 'winner-locked' ), true )
		? $state['status']
		: 'no-winner';
	$winner     = is_string( $state['winner'] ?? null ) && isset( $variantMap[ $state['winner'] ] )
		? $state['winner']
		: null;
	$variants   = array();

	if ( ! empty( $state['variants'] ) && is_array( $state['variants'] ) ) {
		foreach ( $state['variants'] as $variant_row ) {
			if ( ! is_array( $variant_row ) ) {
				continue;
			}

			$variant_key = isset( $variant_row['variantKey'] ) ? $variant_row['variantKey'] : ( $variant_row['variant'] ?? null );
			if ( ! is_string( $variant_key ) || ! isset( $variantMap[ $variant_key ] ) ) {
				continue;
			}

			$variants[] = array(
				'clicks'      => max( 0, (int) ( $variant_row['clicks'] ?? 0 ) ),
				'ctr'         => isset( $variant_row['ctr'] ) && $variant_row['ctr'] <= 1 ? max( 0, (float) $variant_row['ctr'] ) : null,
				'impressions' => max( 0, (int) ( $variant_row['impressions'] ?? 0 ) ),
				'variantKey'  => $variant_key,
			);
		}
	}

	$reason_code = isset( $state['reasonCode'] ) && in_array(
		$state['reasonCode'],
		array( 'off', 'manual', 'locked', 'candidate', 'thresholds-not-met', 'minimum-days', 'allocation', 'overlap', 'invalid-data', 'tie', 'insufficient-data' ),
		true
	)
		? (string) $state['reasonCode']
		: (string) $defaults['reasonCode'];

	return array(
		'evaluatedAt' => isset( $state['evaluatedAt'] ) ? (int) $state['evaluatedAt'] : $defaults['evaluatedAt'],
		'lockedAt'    => isset( $state['lockedAt'] ) ? (int) $state['lockedAt'] : $defaults['lockedAt'],
		'metric'      => 'conversion' === ( $state['metric'] ?? '' ) ? 'conversion' : 'ctr',
		'reasonCode'  => $winner
			? ( 'winner-locked' === $status ? 'locked' : 'candidate' )
			: $reason_code,
		'status'      => $winner ? $status : 'no-winner',
		'variants'    => $variants,
		'windowDays'  => isset( $state['windowDays'] ) ? max( 1, min( 365, (int) $state['windowDays'] ) ) : $defaults['windowDays'],
		'winner'      => $winner,
	);
}

function ab_test_block_get_winner_state_map( $post_id ) {
	$state = get_post_meta( $post_id, AB_TEST_BLOCK_WINNER_META_KEY, true );

	return is_array( $state ) ? $state : array();
}

function ab_test_block_get_winner_state( $post_id, $block_instance_id, $variant_count, $window_days = 14 ) {
	$state_map = ab_test_block_get_winner_state_map( $post_id );
	$state     = isset( $state_map[ $block_instance_id ] ) ? $state_map[ $block_instance_id ] : array();

	return ab_test_block_sanitize_winner_state( $state, $variant_count, $window_days );
}

function ab_test_block_register_meta() {
	register_meta(
		'post',
		AB_TEST_BLOCK_WINNER_META_KEY,
		array(
			'auth_callback'     => static function( $allowed, $key, $post_id ) {
				return current_user_can( 'edit_post', $post_id );
			},
			'sanitize_callback' => static function( $value ) {
				return is_array( $value ) ? $value : array();
			},
			'show_in_rest'      => array(
				'schema' => array(
					'context'              => array( 'edit' ),
					'additionalProperties' => true,
					'default'              => array(),
					'type'                 => 'object',
				),
			),
			'single'            => true,
			'type'              => 'object',
		)
	);
}

function ab_test_block_update_winner_state( $post_id, $block_instance_id, $state, $variant_count, $window_days = 14 ) {
	$state_map                         = ab_test_block_get_winner_state_map( $post_id );
	$state_map[ $block_instance_id ]   = ab_test_block_sanitize_winner_state( $state, $variant_count, $window_days );
	update_post_meta( $post_id, AB_TEST_BLOCK_WINNER_META_KEY, $state_map );

	return $state_map[ $block_instance_id ];
}

/**
 * Wilson score limits with a two-sided Bonferroni adjustment over all arms.
 * Approximate 95% simultaneous coverage for one snapshot, not repeated looks.
 * See https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm
 */
function ab_test_block_rate_interval( $row, $count, $field = 'clicks' ) {
	$n      = (int) $row['impressions'];
	$successes = (int) ( $row[ $field ] ?? 0 );
	$bounds = array(
		'variantKey' => $row['variant'],
		'activeDays' => (int) $row['activeDays'],
	);
	if ( $n < 1 || $successes > $n ) {
		return $bounds;
	}

	// Normal quantile at 1 - 0.05 / ( 2 * number of variants ).
	$z      = 3 === $count ? 2.3939798 : 2.2414027;
	$z2     = $z * $z;
	$p      = $successes / $n;
	$center = ( $successes + $z2 / 2 ) / ( $n + $z2 );
	$margin = $z * sqrt( $n * $p * ( 1 - $p ) + $z2 / 4 ) / ( $n + $z2 );

	$bounds['lower'] = 0 === $successes ? 0.0 : max( 0.0, $center - $margin );
	$bounds['upper'] = $n === $successes ? 1.0 : min( 1.0, $center + $margin );

	return $bounds;
}

function ab_test_block_success_field( $config ) {
	return 'conversion' === ( $config['automaticMetric'] ?? 'ctr' ) ? 'conversions' : 'clicks';
}

/**
 * Pearson goodness of fit on new randomized impressions, alpha = .001.
 * https://www.itl.nist.gov/div898/handbook/eda/section3/eda3674.htm
 * The diagnostic is about observed exposures, not unique people.
 */
function ab_test_block_allocation( $rows, $config ) {
	$total = (int) array_sum( array_column( $rows, 'randomized' ) );
	$weights = $config['weights'] ?? array();
	$sum = array_sum( array_intersect_key( $weights, array_flip( array_column( $rows, 'variant' ) ) ) );
	$ready = $sum > 0 && $total > 0;
	$score = 0.0;
	$samples = array();
	foreach ( $rows as $row ) {
		$expected = $total * ( $weights[ $row['variant'] ] ?? 0 ) / max( 1, $sum );
		$observed = (int) ( $row['randomized'] ?? 0 );
		$samples[] = array( 'variant' => $row['variant'], 'observed' => $observed, 'expected' => round( $expected, 2 ) );
		if ( $expected < 5 ) {
			$ready = false;
		} else {
			$score += ( $observed - $expected ) ** 2 / $expected;
		}
	}
	$status = 'pending';
	if ( $ready ) {
		$status = $score >= ( 3 === count( $rows ) ? 13.815511 : 10.827566 ) ? 'mismatch' : 'balanced';
	}
	return array( 'status' => $status, 'samples' => $samples );
}

function ab_test_block_evaluate_winner( $aggregates, $payload ) {
	$field = ab_test_block_success_field( $payload );
	$minimum = 'conversions' === $field ? (int) ( $payload['minimumConversionsPerVariant'] ?? 1 ) : (int) $payload['minimumClicksPerVariant'];
	$count = count( $aggregates );
	$wait  = static function ( $reason ) {
		return array( 'reasonCode' => $reason, 'winner' => null );
	};
	$has_data = array_sum( array_column( $aggregates, 'impressions' ) ) || array_sum( array_column( $aggregates, $field ) );
	if ( $count < 2 || $count !== (int) $payload['variantCount'] || ! $has_data ) {
		return $wait( 'insufficient-data' );
	}
	foreach ( $aggregates as $row ) {
		if ( $row[ $field ] > $row['impressions'] ) {
			return $wait( 'invalid-data' );
		}
	}
	if ( 'mismatch' === ab_test_block_allocation( $aggregates, $payload )['status'] ) {
		return $wait( 'allocation' );
	}
	foreach ( $aggregates as $row ) {
		if ( $row['impressions'] < max( 1, (int) $payload['minimumImpressionsPerVariant'] ) || $row[ $field ] < $minimum ) {
			return $wait( 'thresholds-not-met' );
		}
	}
	if ( min( array_column( $aggregates, 'activeDays' ) ) < $payload['minimumActiveDays'] ) {
		return $wait( 'minimum-days' );
	}

	$rate = static function ( $row ) use ( $field ) {
		return $row[ $field ] / $row['impressions'];
	};
	usort( $aggregates, static function ( $left, $right ) use ( $rate ) {
		return $rate( $right ) <=> $rate( $left );
	} );
	$best = array_shift( $aggregates );
	if ( $rate( $best ) === $rate( $aggregates[0] ) ) {
		return $wait( 'tie' );
	}

	$lower = ab_test_block_rate_interval( $best, $count, $field )['lower'];
	foreach ( $aggregates as $other ) {
		if ( $lower <= ab_test_block_rate_interval( $other, $count, $field )['upper'] ) {
			return $wait( 'overlap' );
		}
	}
	return array( 'reasonCode' => 'candidate', 'winner' => $best['variant'] );
}

function ab_test_block_refresh_winner( $payload ) {
	$existing_state = ab_test_block_get_winner_state(
		(int) $payload['postId'],
		(string) $payload['blockInstanceId'],
		(int) $payload['variantCount'],
		(int) $payload['evaluationWindowDays']
	);
	$aggregates     = ab_test_block_get_instance_variant_aggregates(
		(int) $payload['postId'],
		(string) $payload['blockInstanceId'],
		(int) $payload['variantCount'],
		(int) $payload['evaluationWindowDays'],
		ab_test_block_split_key( $payload )
	);

	if ( 'running' !== ab_test_block_run_status( $payload ) || ! ab_test_block_is_tracking_enabled() || ( 'clicks' === ab_test_block_success_field( $payload ) && ! $payload['trackClicks'] ) || ! $payload['trackImpressions'] ||
		( $existing_state['metric'] === ( $payload['automaticMetric'] ?? 'ctr' ) && $payload['lockWinnerAfterSelection'] && 'winner-locked' === $existing_state['status'] && $existing_state['winner'] )
	) {
		return array( $existing_state, $aggregates );
	}

	$winner       = ab_test_block_evaluate_winner( $aggregates, $payload );
	$evaluated_at = time();
	$next_state   = array(
		'evaluatedAt' => $evaluated_at,
		'lockedAt'    => null,
		'metric'      => $payload['automaticMetric'] ?? 'ctr',
		'reasonCode'  => ! empty( $winner['winner'] )
			? ( ! empty( $payload['lockWinnerAfterSelection'] ) ? 'locked' : 'candidate' )
			: (string) ( $winner['reasonCode'] ?? 'insufficient-data' ),
		'status'      => ! empty( $winner['winner'] )
			? ( ! empty( $payload['lockWinnerAfterSelection'] ) ? 'winner-locked' : 'candidate' )
			: 'no-winner',
		'variants'    => array_map(
			static function( $aggregate ) {
				return array(
					'clicks'      => (int) $aggregate['clicks'],
					'ctr'         => $aggregate['ctr'],
					'impressions' => (int) $aggregate['impressions'],
					'variantKey'  => (string) $aggregate['variant'],
				);
			},
			$aggregates
		),
		'windowDays'  => (int) $payload['evaluationWindowDays'],
		'winner'      => ! empty( $winner['winner'] ) ? $winner['winner'] : null,
	);

	if ( 'winner-locked' === $next_state['status'] ) {
		$next_state['lockedAt'] = $evaluated_at;
	}

	$stored_state = ab_test_block_update_winner_state(
		(int) $payload['postId'],
		(string) $payload['blockInstanceId'],
		$next_state,
		(int) $payload['variantCount'],
		(int) $payload['evaluationWindowDays']
	);

	return array( $stored_state, $aggregates );
}
