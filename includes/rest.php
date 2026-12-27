<?php
/**
 * REST request validation and routes.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function ab_test_block_load_schema( $schema_name ) {
	static $schemas = array();
	if ( isset( $schemas[ $schema_name ] ) ) {
		return $schemas[ $schema_name ];
	}

	$schema_dir = ab_test_block_get_api_schema_dir();
	if ( ! $schema_dir ) {
		return null;
	}

	$path = trailingslashit( $schema_dir ) . $schema_name . '.schema.json';
	if ( ! file_exists( $path ) ) {
		return null;
	}

	$decoded = json_decode( file_get_contents( $path ), true );

	if ( ! is_array( $decoded ) ) {
		return null;
	}
	$schemas[ $schema_name ] = ab_test_block_sanitize_rest_schema( $decoded );

	return $schemas[ $schema_name ];
}

function ab_test_block_sanitize_rest_schema( $schema ) {
	if ( ! is_array( $schema ) ) {
		return $schema;
	}

	unset( $schema['$schema'], $schema['title'] );
	if ( 'uint32' === ( $schema['x-typeTag'] ?? '' ) || ( isset( $schema['enum'] ) && 'number' === ( $schema['type'] ?? '' ) ) ) {
		$schema['type']    = 'integer';
		$schema['minimum'] = $schema['minimum'] ?? 0;
		$schema['maximum'] = $schema['maximum'] ?? 4294967295;
	}

	if ( isset( $schema['properties'] ) && is_array( $schema['properties'] ) ) {
		foreach ( $schema['properties'] as $key => $property_schema ) {
			$schema['properties'][ $key ] = ab_test_block_sanitize_rest_schema( $property_schema );
		}
	}

	if ( isset( $schema['items'] ) && is_array( $schema['items'] ) ) {
		$schema['items'] = ab_test_block_sanitize_rest_schema( $schema['items'] );
	}

	return $schema;
}

function ab_test_block_validate_and_sanitize_request( $value, $schema_name, $param_name ) {
	$schema = ab_test_block_load_schema( $schema_name );
	if ( ! is_array( $schema ) ) {
		return new WP_Error( 'missing_schema', __( 'Missing REST schema.', 'wptypia-ab-test-block' ), array( 'status' => 500 ) );
	}

	$validation = rest_validate_value_from_schema( $value, $schema, $param_name );
	if ( is_wp_error( $validation ) ) {
		$validation->add_data( array( 'status' => 400 ) );
		return $validation;
	}

	return rest_sanitize_value_from_schema( $value, $schema, $param_name );
}

/**
 * Bind a short-lived event token to the rendered variant and its saved block.
 * No visitor identifier is required. The token is not an editor credential.
 */
function ab_test_block_create_public_write_token( $post_id, $block_id, $experiment_id, $variant, $expiry = null ) {
	$expiry  = $expiry ?? time() + AB_TEST_BLOCK_PUBLIC_WRITE_TTL;
	$message = wp_json_encode( array( 'ab-test-block/event', (int) $post_id, $block_id, $experiment_id, $variant, $expiry ) );

	return $expiry . '.' . hash_hmac( 'sha256', $message, wp_salt( 'nonce' ) );
}

function ab_test_block_can_write_publicly( WP_REST_Request $request ) {
	$payload = $request->get_json_params();
	$token   = $payload['publicWriteToken'] ?? '';
	if ( ! is_string( $token ) || ! preg_match( '/^([0-9]{10})\.[a-f0-9]{64}$/D', $token, $parts ) || (int) $parts[1] < time() ) {
		return false;
	}

	$payload = ab_test_block_validate_and_sanitize_request( $payload, 'record-event-request', 'body' );
	if ( is_wp_error( $payload ) ) {
		return $payload;
	}

	$expected = ab_test_block_create_public_write_token(
		$payload['postId'],
		$payload['blockInstanceId'],
		$payload['experimentId'],
		$payload['variant'],
		(int) $parts[1]
	);

	return hash_equals( $expected, $token );
}

function ab_test_block_can_edit_experiment( WP_REST_Request $request ) {
	// Use the same source as the handler, even when a query and body overlap.
	$params = in_array( $request->get_method(), array( 'GET', 'HEAD' ), true ) ? $request->get_query_params() : $request->get_json_params();
	$id     = $params['postId'] ?? 0;

	return is_numeric( $id ) && $id > 0 && current_user_can( 'edit_post', (int) $id );
}

function ab_test_block_handle_record_event( WP_REST_Request $request ) {
	$payload = ab_test_block_validate_and_sanitize_request( $request->get_json_params(), 'record-event-request', 'body' );
	if ( is_wp_error( $payload ) ) {
		return $payload;
	}

	$post_id = (int) $payload['postId'];
	$post    = get_post( $post_id );
	$config  = ab_test_block_get_post_experiment_attributes( $post_id, $payload['experimentId'], $payload['blockInstanceId'] );
	if ( ! $post || ! is_post_publicly_viewable( $post ) || ! $config ||
		! ab_test_block_sanitize_variant_key( $payload['variant'], $config['variantCount'] ) ) {
		return new WP_Error( 'ab_test_block_invalid_event', __( 'This experiment is no longer available.', 'wptypia-ab-test-block' ), array( 'status' => 403 ) );
	}

	$response = array(
		'accepted'        => true,
		'blockInstanceId' => $config['blockInstanceId'],
		'counted'         => false,
		'eventType'       => $payload['eventType'],
		'experimentId'    => $config['experimentId'],
		'postId'          => $post_id,
		'variant'         => $payload['variant'],
	);
	$conversion = 'conversion' === $payload['eventType'];
	$enabled    = 'click' === $payload['eventType'] ? $config['trackClicks'] : $config['trackImpressions'];
	if ( 'running' !== ab_test_block_run_status( $config ) ||
		( $conversion && ( '' === $config['goalKey'] || ( $payload['goalKey'] ?? '' ) !== $config['goalKey'] ) ) ) {
		return rest_ensure_response( $response );
	}
	if ( ! $enabled || ! ab_test_block_is_tracking_enabled() || ! empty( $payload['preview'] ) ||
		'query-preview' === ( $payload['source'] ?? '' ) ) {
		return rest_ensure_response( $response );
	}

	$payload['includeImpression'] = ( 'click' === $payload['eventType'] || $conversion ) && $config['trackImpressions'] && ! empty( $payload['includeImpression'] );
	unset( $payload['splitKey'] );
	if ( 'weighted-random' === ( $payload['source'] ?? '' ) && ( 'impression' === $payload['eventType'] || $payload['includeImpression'] ) ) {
		$payload['splitKey'] = ab_test_block_split_key( $config );
	}
	$recorded = ab_test_block_record_event( $payload );
	if ( false === $recorded ) {
		return rest_ensure_response( $response );
	}
	if ( is_wp_error( $recorded ) ) {
		return $recorded;
	}

	$response['counted'] = true;
	if ( $config['productId'] && ( 'impression' === $payload['eventType'] || $payload['includeImpression'] ) ) {
		do_action( 'ab_test_block_exposed', $config, $payload );
	}
	if ( $payload['includeImpression'] ) {
		$response['impressionIncluded'] = true;
	}
	$aggregates          = null;
	$by_goal = 'conversion' === $config['automaticMetric'];
	$evaluates = 'impression' === $payload['eventType'] || $payload['includeImpression'] || ( $by_goal ? $conversion : 'click' === $payload['eventType'] );
	if ( $evaluates && 'automatic' === $config['winnerMode'] && $config['trackImpressions'] && ( $by_goal || $config['trackClicks'] ) ) {
		$config['postId'] = $post_id;
		list( $state, $aggregates ) = ab_test_block_refresh_winner( $config );
		$response['winnerStatus'] = $state['status'];
		if ( $state['winner'] ) {
			$response['winner'] = $state['winner'];
		}
	}

	// Public events never read the cross-post report, even for a logged-in editor.
	if ( $config['shareStats'] && '' === $post->post_password ) {
		$instance = ab_test_block_get_instance_scope(
			$post_id, $config['blockInstanceId'], $config['experimentId'],
			$config['variantCount'], $config['evaluationWindowDays'], $aggregates
		);
		// Keep existing analytics clients compatible. Both scopes cover this block only.
		$experiment = $instance;
		unset( $experiment['postId'], $experiment['blockInstanceId'] );
		$experiment['postCount']          = 1;
		$experiment['blockInstanceCount'] = 1;
		$response['stats'] = array( 'instance' => $instance, 'experiment' => $experiment );
	}

	return rest_ensure_response( $response );
}

/** Reports depend on the current user's edit permissions on each source post. */
function ab_test_block_private_report_response( $data ) {
	$response = rest_ensure_response( $data );
	$response->header( 'Cache-Control', 'private, no-store' );
	return $response;
}

function ab_test_block_handle_reevaluate( WP_REST_Request $request ) {
	$payload = ab_test_block_validate_and_sanitize_request( $request->get_json_params(), 'reevaluate-request', 'body' );
	if ( is_wp_error( $payload ) ) {
		return $payload;
	}

	$config = ab_test_block_get_post_experiment_attributes( $payload['postId'], $payload['experimentId'], $payload['blockInstanceId'] );
	if ( ! $config || $payload['metric'] !== $config['automaticMetric'] ) {
		return new WP_Error( 'ab_test_block_unsaved', __( 'Save the experiment before evaluating it.', 'wptypia-ab-test-block' ), array( 'status' => 409 ) );
	}
	// Older clients omit this field. Always evaluate with the saved rule.
	$payload['minimumActiveDays'] = $payload['minimumActiveDays'] ?? $config['minimumActiveDays'];
	$payload['minimumConversionsPerVariant'] = $payload['minimumConversionsPerVariant'] ?? $config['minimumConversionsPerVariant'];
	foreach ( array( 'variantCount', 'evaluationWindowDays', 'minimumActiveDays', 'minimumImpressionsPerVariant', 'minimumClicksPerVariant', 'minimumConversionsPerVariant', 'lockWinnerAfterSelection' ) as $key ) {
		if ( $config[ $key ] !== $payload[ $key ] ) {
			return new WP_Error( 'ab_test_block_unsaved', __( 'Save your updated rules before evaluating them.', 'wptypia-ab-test-block' ), array( 'status' => 409 ) );
		}
	}

	$config['postId'] = (int) $payload['postId'];
	list( $state, $aggregates ) = ab_test_block_refresh_winner( $config );
	$stats = ab_test_block_editor_report( $config, $aggregates );

	return ab_test_block_private_report_response( ab_test_block_build_reevaluate_response( $state, $aggregates, $stats ) );
}

function ab_test_block_build_reevaluate_response( $state, $aggregates, $stats ) {
	foreach ( $aggregates as $index => $row ) {
		if ( null === $row['ctr'] ) {
			unset( $aggregates[ $index ]['ctr'] );
		}
	}
	$response = array(
		'evaluatedAt' => (int) ( $state['evaluatedAt'] ?? time() ),
		'metric'      => $stats['report']['metric'] ?? 'ctr',
		'reasonCode'  => (string) ( $state['reasonCode'] ?? 'insufficient-data' ),
		'status'      => (string) $state['status'],
		'stats'       => $stats,
		'variants'    => $aggregates,
	);

	if ( ! empty( $state['lockedAt'] ) ) {
		$response['lockedAt'] = (int) $state['lockedAt'];
	}

	if ( ! empty( $state['winner'] ) ) {
		$response['winner'] = (string) $state['winner'];
	}

	return $response;
}

function ab_test_block_handle_stats( WP_REST_Request $request ) {
	$query_params = $request->get_query_params();
	$query_params = is_array( $query_params ) ? $query_params : array();
	unset( $query_params['rest_route'], $query_params['_locale'], $query_params['_wpnonce'] );
	$payload = ab_test_block_validate_and_sanitize_request( $query_params, 'stats-request', 'query' );
	if ( is_wp_error( $payload ) ) {
		return $payload;
	}

	$config = ab_test_block_get_post_experiment_attributes( $payload['postId'], $payload['experimentId'], $payload['blockInstanceId'] );
	if ( ! $config ) {
		// A new or duplicated block has no saved run. Never query another run's counters.
		$empty = ab_test_block_format_aggregates( array(), $payload['variantCount'] );
		$scope = ab_test_block_build_stats_scope_snapshot( $payload['experimentId'], $payload['variantCount'], $empty, array() );
		return ab_test_block_private_report_response( array( 'instance' => $scope, 'experiment' => $scope ) );
	}

	$config['postId']               = (int) $payload['postId'];
	$config['variantCount']         = (int) $payload['variantCount'];
	$config['evaluationWindowDays'] = (int) $payload['evaluationWindowDays'];
	$config['minimumActiveDays']    = min( $config['minimumActiveDays'], $config['evaluationWindowDays'] );
	return ab_test_block_private_report_response( ab_test_block_editor_report( $config ) );
}

function ab_test_block_register_routes() {
	register_rest_route(
		'abtest-block/v1',
		'/experiments',
		array(
			'methods'             => WP_REST_Server::READABLE,
			'callback'            => 'ab_test_block_handle_dashboard',
			'permission_callback' => static function () {
				return current_user_can( 'edit_posts' ) || current_user_can( 'edit_pages' );
			},
			'args'                => array(
				'before' => array( 'type' => 'integer', 'minimum' => 0, 'maximum' => 4294967295 ),
			),
		)
	);

	register_rest_route(
		'abtest-block/v1',
		'/assign',
		array(
			'methods'             => WP_REST_Server::CREATABLE,
			'callback'            => 'ab_test_block_handle_assignment',
			'permission_callback' => 'ab_test_block_can_request_assignment',
		)
	);

	register_rest_route(
		'abtest-block/v1',
		'/event',
		array(
			'methods'             => WP_REST_Server::CREATABLE,
			'callback'            => 'ab_test_block_handle_record_event',
			'permission_callback' => 'ab_test_block_can_write_publicly',
		)
	);

	register_rest_route(
		'abtest-block/v1',
		'/reevaluate',
		array(
			'methods'             => WP_REST_Server::CREATABLE,
			'callback'            => 'ab_test_block_handle_reevaluate',
			'permission_callback' => 'ab_test_block_can_edit_experiment',
		)
	);

	register_rest_route(
		'abtest-block/v1',
		'/stats',
		array(
			'methods'             => WP_REST_Server::READABLE,
			'callback'            => 'ab_test_block_handle_stats',
			'permission_callback' => 'ab_test_block_can_edit_experiment',
		)
	);
}
