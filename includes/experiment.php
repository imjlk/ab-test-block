<?php
/**
 * Experiment settings and saved block lookup.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function ab_test_block_variant_keys( $variant_count ) {
	return 3 === (int) $variant_count ? array( 'a', 'b', 'c' ) : array( 'a', 'b' );
}

function ab_test_block_get_default_weights( $variant_count ) {
	return 3 === (int) $variant_count
		? array(
			'a' => 34,
			'b' => 33,
			'c' => 33,
		)
		: array(
			'a' => 50,
			'b' => 50,
		);
}

function ab_test_block_clamp_weight( $value ) {
	return max( 0, min( 100, (int) round( (float) $value ) ) );
}

function ab_test_block_sanitize_weights( $weights, $variant_count ) {
	$sanitized = ab_test_block_get_default_weights( $variant_count );

	if ( ! is_array( $weights ) ) {
		return $sanitized;
	}

	foreach ( ab_test_block_variant_keys( $variant_count ) as $variant_key ) {
		if ( array_key_exists( $variant_key, $weights ) ) {
			$sanitized[ $variant_key ] = ab_test_block_clamp_weight( $weights[ $variant_key ] );
		}
	}

	return $sanitized;
}

function ab_test_block_generate_block_instance_id() {
	return strtolower( wp_generate_password( 16, false, false ) );
}

function ab_test_block_generate_experiment_id( $block_instance_id ) {
	return 'experiment_' . substr( sanitize_key( $block_instance_id ), 0, 8 );
}

function ab_test_block_generate_experiment_label() {
	return 'Experiment';
}

function ab_test_block_sanitize_variant_key( $variant_key, $variant_count ) {
	$variant_key = is_string( $variant_key ) ? strtolower( trim( $variant_key ) ) : '';

	return in_array( $variant_key, ab_test_block_variant_keys( $variant_count ), true )
		? $variant_key
		: null;
}

function ab_test_block_get_front_render_mode( $front_render_mode ) {
	return in_array( $front_render_mode, array( 'css-hide', 'cache' ), true ) ? $front_render_mode : 'dom-prune';
}

function ab_test_block_sanitize_experiment_attributes( $attributes ) {
	$attributes        = is_array( $attributes ) ? $attributes : array();
	$variant_count     = 3 === (int) ( $attributes['variantCount'] ?? 2 ) ? 3 : 2;
	$block_instance_id = isset( $attributes['blockInstanceId'] ) ? sanitize_key( (string) $attributes['blockInstanceId'] ) : '';
	$block_instance_id = strlen( $block_instance_id ) >= 8 ? substr( $block_instance_id, 0, 64 ) : ab_test_block_generate_block_instance_id();
	$experiment_id     = isset( $attributes['experimentId'] ) ? sanitize_key( (string) $attributes['experimentId'] ) : '';
	$experiment_id     = ( '' !== $experiment_id && 'experiment' !== $experiment_id )
		? substr( $experiment_id, 0, 191 )
		: ab_test_block_generate_experiment_id( $block_instance_id );
	$experiment_label  = isset( $attributes['experimentLabel'] ) ? sanitize_text_field( (string) $attributes['experimentLabel'] ) : '';
	$experiment_label  = '' !== $experiment_label ? wp_html_excerpt( $experiment_label, 120, '' ) : ab_test_block_generate_experiment_label();
	$preview_query_key = isset( $attributes['previewQueryKey'] ) ? sanitize_key( (string) $attributes['previewQueryKey'] ) : '';
	$preview_query_key = '' !== $preview_query_key ? substr( $preview_query_key, 0, 50 ) : 'abtest';
	$front_render_mode = ab_test_block_get_front_render_mode( $attributes['frontRenderMode'] ?? 'dom-prune' );
	$sticky_scope      = isset( $attributes['stickyScope'] ) ? (string) $attributes['stickyScope'] : 'instance';
	$sticky_scope      = in_array( $sticky_scope, array( 'instance', 'experiment' ), true ) ? $sticky_scope : 'instance';
	$winner_mode       = isset( $attributes['winnerMode'] ) ? (string) $attributes['winnerMode'] : 'off';
	$winner_mode       = in_array( $winner_mode, array( 'off', 'manual', 'automatic' ), true ) ? $winner_mode : 'off';
	$manual_winner     = ab_test_block_sanitize_variant_key( $attributes['manualWinner'] ?? null, $variant_count );
	$variant_keys      = ab_test_block_variant_keys( $variant_count );
	$fallback_winner   = $variant_keys[0];
	$window_days       = max( 1, min( 365, (int) ( $attributes['evaluationWindowDays'] ?? 14 ) ) );

	return array(
		'automaticMetric'              => 'conversion' === ( $attributes['automaticMetric'] ?? '' ) && '' !== sanitize_key( $attributes['goalKey'] ?? '' ) ? 'conversion' : 'ctr',
		'minimumConversionsPerVariant' => max( 0, min( 1000000, (int) ( $attributes['minimumConversionsPerVariant'] ?? 1 ) ) ),
		'deviceTarget'                 => in_array( $attributes['deviceTarget'] ?? '', array( 'mobile', 'desktop' ), true ) ? $attributes['deviceTarget'] : 'all',
		'loginTarget'                  => in_array( $attributes['loginTarget'] ?? '', array( 'guest', 'member' ), true ) ? $attributes['loginTarget'] : 'all',
		'utmSource'                    => strtolower( wp_html_excerpt( sanitize_text_field( $attributes['utmSource'] ?? '' ), 80 ) ),
		'referrerHost'                 => strtolower( substr( sanitize_text_field( $attributes['referrerHost'] ?? '' ), 0, 253 ) ),
		'productId'                    => max( 0, min( 4294967295, (int) ( $attributes['productId'] ?? 0 ) ) ),
		'runState'                     => in_array( $attributes['runState'] ?? '', array( 'paused', 'ended' ), true ) ? $attributes['runState'] : 'running',
		'startUTC'                     => ab_test_block_schedule_value( $attributes['startUTC'] ?? '' ),
		'endUTC'                       => ab_test_block_schedule_value( $attributes['endUTC'] ?? '' ),
		'goalKey'                      => substr( sanitize_key( $attributes['goalKey'] ?? '' ), 0, 48 ),
		'blockInstanceId'              => $block_instance_id,
		'emitBrowserEvents'            => (bool) ( $attributes['emitBrowserEvents'] ?? true ),
		'emitClarityHook'              => ! empty( $attributes['emitClarityHook'] ),
		'emitDataLayer'                => ! empty( $attributes['emitDataLayer'] ),
		'emitKexpLayer'                => ! empty( $attributes['emitKexpLayer'] ),
		'evaluationWindowDays'         => $window_days,
		'minimumActiveDays'            => max( 1, min( $window_days, (int) ( $attributes['minimumActiveDays'] ?? 3 ) ) ),
		'experimentId'                 => $experiment_id,
		'experimentLabel'              => $experiment_label,
		'frontRenderMode'              => $front_render_mode,
		'lockWinnerAfterSelection'     => (bool) ( $attributes['lockWinnerAfterSelection'] ?? true ),
		'manualWinner'                 => 'manual' === $winner_mode ? ( $manual_winner ?: $fallback_winner ) : null,
		'minimumClicksPerVariant'      => max( 0, (int) ( $attributes['minimumClicksPerVariant'] ?? 1 ) ),
		'minimumImpressionsPerVariant' => max( 0, (int) ( $attributes['minimumImpressionsPerVariant'] ?? 100 ) ),
		'previewQueryKey'              => $preview_query_key,
		'shareStats'                   => ! empty( $attributes['shareStats'] ),
		'showRuntimeLabel'             => ! empty( $attributes['showRuntimeLabel'] ),
		'stickyAssignment'             => array_key_exists( 'stickyAssignment', $attributes ) ? ! empty( $attributes['stickyAssignment'] ) : true,
		'stickyScope'                  => $sticky_scope,
		'trackClicks'                  => array_key_exists( 'trackClicks', $attributes ) ? ! empty( $attributes['trackClicks'] ) : true,
		'trackImpressions'             => array_key_exists( 'trackImpressions', $attributes ) ? ! empty( $attributes['trackImpressions'] ) : true,
		'variantCount'                 => $variant_count,
		'weights'                      => ab_test_block_sanitize_weights( $attributes['weights'] ?? null, $variant_count ),
		'winnerMode'                   => $winner_mode,
	);
}

function ab_test_block_is_tracking_enabled() {
	if ( defined( 'AB_TEST_BLOCK_DISABLE_TRACKING' ) && AB_TEST_BLOCK_DISABLE_TRACKING ) {
		return false;
	}

	return (bool) apply_filters( 'ab_test_block_tracking_enabled', true );
}

function ab_test_block_find_experiment_attributes_in_blocks( $blocks, $experiment_id = null, $block_instance_id = null ) {
	if ( ! is_array( $blocks ) ) {
		return null;
	}

	foreach ( $blocks as $block ) {
		if ( ! is_array( $block ) ) {
			continue;
		}

		if ( 'abtest-block/test' === ( $block['blockName'] ?? null ) ) {
			$attributes = ab_test_block_sanitize_experiment_attributes( $block['attrs'] ?? array() );

			$matches_experiment = null === $experiment_id || (string) $attributes['experimentId'] === (string) $experiment_id;
			$matches_instance   = null === $block_instance_id || (string) $attributes['blockInstanceId'] === (string) $block_instance_id;

			if ( $matches_experiment && $matches_instance ) {
				return $attributes;
			}
		}

		$inner_match = ab_test_block_find_experiment_attributes_in_blocks(
			$block['innerBlocks'] ?? array(),
			$experiment_id,
			$block_instance_id
		);

		if ( is_array( $inner_match ) ) {
			return $inner_match;
		}
	}

	return null;
}

function ab_test_block_collect_experiment_attributes_in_blocks( $blocks, $experiment_id = null ) {
	if ( ! is_array( $blocks ) ) {
		return array();
	}

	$matches = array();

	foreach ( $blocks as $block ) {
		if ( ! is_array( $block ) ) {
			continue;
		}

		if ( 'abtest-block/test' === ( $block['blockName'] ?? null ) ) {
			$attributes = ab_test_block_sanitize_experiment_attributes( $block['attrs'] ?? array() );

			if ( null === $experiment_id || (string) $attributes['experimentId'] === (string) $experiment_id ) {
				$matches[] = $attributes;
			}
		}

		$matches = array_merge(
			$matches,
			ab_test_block_collect_experiment_attributes_in_blocks(
				$block['innerBlocks'] ?? array(),
				$experiment_id
			)
		);
	}

	return $matches;
}

function ab_test_block_get_post_experiment_attributes( $post_id, $experiment_id = null, $block_instance_id = null ) {
	$post = get_post( (int) $post_id );

	if ( ! $post instanceof WP_Post || '' === (string) $post->post_content ) {
		return null;
	}

	return ab_test_block_find_experiment_attributes_in_blocks(
		parse_blocks( $post->post_content ),
		$experiment_id,
		$block_instance_id
	);
}
