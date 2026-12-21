<?php
/**
 * Shared HTML contains all public variants and no visitor-specific decision.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function ab_test_block_cache_revision( $post_id ) {
	return substr( hash( 'sha256', (string) get_post_field( 'post_content', $post_id, 'raw' ) ), 0, 16 );
}

function ab_test_block_cache_shell( $block, $config, $post_id ) {
	list( $html, $active, $error ) = ab_test_block_render_variants( $block, $config, 'a' );
	unset( $config['productId'], $config['loginTarget'], $config['deviceTarget'], $config['experimentLabel'], $config['shareStats'], $config['startUTC'], $config['endUTC'] );
	$instance = $config['blockInstanceId'];
	$test     = $config['experimentId'];
	$scope    = $config['stickyScope'];
	$context  = array_merge(
		$config,
		array(
			'postId'           => $post_id,
			'assignmentUrl'    => rest_url( 'abtest-block/v1/assign' ),
			'eventUrl'         => rest_url( 'abtest-block/v1/event' ),
			'revision'         => ab_test_block_cache_revision( $post_id ),
			'initialError'     => $error,
			'showRuntimeLabel' => false,
			'stickyCookieName' => ab_test_block_get_sticky_cookie_name( $post_id, $instance, $test, $scope ),
			'stickyStorageKey' => ab_test_block_get_sticky_storage_key( $post_id, $instance, $test, $scope ),
		)
	);
	return array( $context, $html );
}

/** Only public, unprotected posts containing that exact cache-enabled block qualify. */
function ab_test_block_can_request_assignment( WP_REST_Request $request ) {
	$data = ab_test_block_validate_and_sanitize_request( $request->get_json_params(), 'assign-request', 'body' );
	if ( is_wp_error( $data ) ) {
		return $data;
	}
	$post = get_post( $data['postId'] );
	return $post && ! $post->post_password && is_post_publicly_viewable( $post );
}

function ab_test_block_handle_assignment( WP_REST_Request $request ) {
	$data = ab_test_block_validate_and_sanitize_request( $request->get_json_params(), 'assign-request', 'body' );
	if ( is_wp_error( $data ) ) {
		return $data;
	}
	$post_id  = (int) $data['postId'];
	$instance = $data['blockInstanceId'];
	$test     = $data['experimentId'];
	$config   = ab_test_block_get_post_experiment_attributes( $post_id, $test, $instance );
	if ( ! $config || 'cache' !== $config['frontRenderMode'] || ab_test_block_cache_revision( $post_id ) !== $data['revision'] ) {
		return new WP_Error( 'ab_test_block_stale', __( 'This experiment is no longer available.', 'wptypia-ab-test-block' ), array( 'status' => 409 ) );
	}

	$state    = ab_test_block_get_winner_state( $post_id, $instance, $config['variantCount'] );
	$config['inAudience'] = ab_test_block_in_audience( $config, $data );
	$enabled  = $config['inAudience'] && 'running' === ab_test_block_run_status( $config ) && ab_test_block_is_tracking_enabled();
	$preview  = ab_test_block_sanitize_variant_key( $data['preview'] ?? null, $config['variantCount'] );
	$config['stickyAssignment'] = $enabled && $config['stickyAssignment'];
	$pick     = ab_test_block_resolve_front_assignment( $config, $post_id, $state, $preview ?: false );
	$track    = $enabled && ! $pick['preview'];
	$body     = array(
		'variant'      => $pick['variant'],
		'source'       => $pick['source'],
		'tracking'     => $track,
		'winnerStatus' => $state['status'],
	);
	if ( $state['winner'] ) {
		$body['winner'] = $state['winner'];
	}
	if ( $config['showRuntimeLabel'] && ( $enabled || $preview ) ) {
		$body['label'] = ab_test_block_format_runtime_label( $test, $pick['variant'], $pick['source'] );
	}
	if ( $track && $config['stickyAssignment'] ) {
		$body['stickyCookieTtlDays'] = ab_test_block_get_sticky_cookie_ttl_days();
	}
	if ( $track && ( $config['trackImpressions'] || $config['trackClicks'] ) ) {
		$body['publicWriteToken'] = ab_test_block_create_public_write_token( $post_id, $instance, $test, $pick['variant'] );
	}
	$response = rest_ensure_response( $body );
	$response->header( 'Cache-Control', 'no-store, private' );
	return $response;
}
