<?php
/**
 * Run with wp eval-file in a disposable WordPress install.
 */

if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) {
	exit;
}

function abtb_assert( $condition, $message ) {
	if ( ! $condition ) {
		throw new RuntimeException( $message );
	}
}

function abtb_request( $endpoint, array $params ) {
	global $abtb_responses;
	$query = in_array( $endpoint, array( 'stats', 'experiments' ), true );
	$req   = new WP_REST_Request( $query ? 'GET' : 'POST', '/abtest-block/v1/' . $endpoint );
	if ( $query ) {
		$req->set_query_params( $params );
	} else {
		$req->set_header( 'Content-Type', 'application/json' );
		$req->set_body( wp_json_encode( $params ) );
	}
	$response = rest_do_request( $req );
	if ( 200 === $response->get_status() ) {
		$abtb_responses[] = array( 'endpoint' => $endpoint, 'data' => $response->get_data() );
	}
	return $response;
}

/** Exercise the registered routes with the same experiment on three posts. */
function abtb_verify_report_access( $config, $rules, $event ) {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/user.php';
	$admin = get_current_user_id();
	$user  = wp_insert_user( array(
		'user_login' => 'abtb-' . wp_generate_uuid4(),
		'user_pass'  => wp_generate_password(),
		'role'       => 'author',
	) );
	abtb_assert( ! is_wp_error( $user ), 'Could not create the test author' );
	$posts = array();
	$table = ab_test_block_get_stats_table_name();
	$exp   = 'scope_' . wp_generate_uuid4();
	$block = $config['blockInstanceId'];
	$other = 'otherblock02';
	$make_block = static function ( $id, $share ) use ( $config, $exp ) {
		$attrs = array_merge( $config, array( 'experimentId' => $exp, 'blockInstanceId' => $id, 'shareStats' => $share ) );
		return '<!-- wp:abtest-block/test ' . wp_json_encode( $attrs ) . ' /-->';
	};
	try {
		foreach ( array( $user, $user, $admin ) as $i => $author ) {
			$markup = $make_block( $block, 0 === $i );
			if ( 0 === $i ) {
				$markup .= $make_block( $other, false );
			}
			$id = wp_insert_post( array(
				'post_author'  => $author,
				'post_title'   => 'Report scope ' . $i,
				'post_content' => wp_slash( $markup ),
				'post_status'  => 'publish',
			) );
			abtb_assert( $id > 0, 'Failed to create report fixture' );
			$posts[] = $id;
		}
		$time = time();
		foreach ( array( array( 0, $other, 2 ), array( 1, $block, 4 ), array( 2, $block, 8 ) ) as $fixture ) {
			list( $i, $instance, $views ) = $fixture;
			$stamp = gmdate( 'Y-m-d H:i:s', $time + $i * 3600 );
			foreach ( array( 'impression' => $views, 'click' => $views / 2 ) as $type => $number ) {
				abtb_assert( 1 === $wpdb->insert( $table, array(
					'post_id' => $posts[ $i ], 'block_instance_id' => $instance, 'experiment_id' => $exp,
					'variant_key' => 'a', 'event_type' => $type, 'event_count' => $number,
					'event_date' => gmdate( 'Y-m-d', $time ), 'created_at' => $stamp, 'updated_at' => $stamp,
				) ), 'Could not seed report counts' );
			}
		}
		$query = array(
			'postId' => $posts[0], 'experimentId' => $exp, 'blockInstanceId' => $block,
			'variantCount' => 2, 'evaluationWindowDays' => 7,
		);
		$write = $query + array( 'publicWriteToken' => ab_test_block_create_public_write_token( $posts[0], $block, $exp, 'a' ) ) + $event;
		wp_set_current_user( 0 );
		$public = abtb_request( 'event', $write )->get_data();
		abtb_assert( ! empty( $public['counted'] ) && isset( $public['stats'] ), 'Public opt-in should share this block' );
		$scope = $public['stats']['experiment'];
		abtb_assert( 1 === $scope['postCount'] && 1 === $scope['blockInstanceCount'] &&
			1 === $scope['variants'][0]['impressions'] && 0 === $scope['variants'][0]['clicks'] &&
			$scope['variants'] === $public['stats']['instance']['variants'] && $scope['updatedAt'] === $public['stats']['instance']['updatedAt'] &&
			! isset( $public['stats']['report'] ), 'Opt-in must not reveal another placement or its last activity' );
		$hidden = array(
			'blockInstanceId' => $other,
			'publicWriteToken' => ab_test_block_create_public_write_token( $posts[0], $other, $exp, 'a' ),
		) + $write;
		$reply = abtb_request( 'event', $hidden )->get_data();
		abtb_assert( ! empty( $reply['counted'] ) && ! isset( $reply['stats'] ), 'A sibling must opt in independently' );

		wp_set_current_user( $user );
		$denied = array( 'postId' => $posts[2] ) + $query;
		abtb_assert( 403 === abtb_request( 'stats', $denied )->get_status() &&
			403 === abtb_request( 'reevaluate', $denied + $rules )->get_status(), 'Deny access to another author’s report' );
		$head = new WP_REST_Request( 'HEAD', '/abtest-block/v1/stats' );
		$head->set_query_params( $denied );
		$head->set_header( 'Content-Type', 'application/json' );
		$head->set_body( wp_json_encode( $query ) );
		abtb_assert( 403 === rest_do_request( $head )->get_status(), 'HEAD must authorize the same post as GET' );
		foreach ( array( $user, $admin ) as $reader ) {
			wp_set_current_user( $reader );
			$all = $admin === $reader;
			foreach ( array( 'stats', 'reevaluate' ) as $route ) {
				$reply = abtb_request( $route, 'stats' === $route ? $query : $query + $rules );
				abtb_assert( 200 === $reply->get_status(), 'Allow access to owned reports' );
				abtb_assert( 'private, no-store' === $reply->get_headers()['Cache-Control'], 'Do not cache private reports' );
				$data = $reply->get_data();
				$data = 'stats' === $route ? $data : $data['stats'];
				$scope = $data['experiment'];
				abtb_assert( 1 === $data['instance']['variants'][0]['impressions'] && 1 === count( $data['report']['daily'] ), 'Daily and instance counts must remain local' );
				abtb_assert( ( $all ? 3 : 2 ) === $scope['postCount'] && ( $all ? 4 : 3 ) === $scope['blockInstanceCount'] &&
					( $all ? 16 : 8 ) === $scope['variants'][0]['impressions'] && ( $all ? 7 : 3 ) === $scope['variants'][0]['clicks'] &&
					$time + ( $all ? 7200 : 3600 ) === $scope['updatedAt'], $route . ' must filter every counter and timestamp by source post' );
			}
		}
		$admin_event = abtb_request( 'event', $write )->get_data();
		abtb_assert( 2 === $admin_event['stats']['experiment']['variants'][0]['impressions'], 'Public responses must stay local for administrators too' );

		// A token from before password protection must no longer return counters.
		abtb_assert( $posts[0] === wp_update_post( array(
			'ID'            => $posts[0],
			'post_password' => wp_generate_password( 12, false ),
		) ), 'Failed to protect the original post' );
		wp_set_current_user( 0 );
		$protected = abtb_request( 'event', $write );
		abtb_assert( 200 === $protected->get_status() && ! isset( $protected->get_data()['stats'] ), 'Password-protected posts must keep counters private' );
	} finally {
		wp_set_current_user( $admin );
		foreach ( $posts as $id ) {
			wp_delete_post( $id, true );
			$wpdb->delete( $table, array( 'post_id' => $id ) );
		}
		wp_delete_user( $user );
	}
}

global $abtb_responses;
$abtb_responses = array();
$abtb_original_user = get_current_user_id();
$abtb_config = array(
	'blockInstanceId'              => 'regression123',
	'experimentId'                 => 'test_' . wp_generate_uuid4(),
	'weights'                      => array( 'a' => 100, 'b' => 0 ),
	'minimumClicksPerVariant'      => 0,
	'minimumImpressionsPerVariant' => 2,
	'evaluationWindowDays'         => 7,
	'winnerMode'                   => 'automatic',
);

$abtb_validator = require file_exists( WP_CONTENT_DIR . '/qa/typia-validator.php' )
	? WP_CONTENT_DIR . '/qa/typia-validator.php'
	: WP_PLUGIN_DIR . '/wptypia-ab-test-block/src/blocks/experiment/typia-validator.php';
foreach ( array( '가', '🎉' ) as $abtb_char ) {
	foreach ( array( 119, 120, 121 ) as $abtb_length ) {
		$abtb_label = str_repeat( $abtb_char, $abtb_length );
		$abtb_attrs = $abtb_config + array( 'experimentLabel' => $abtb_label );
		abtb_assert( ( $abtb_length <= 120 ) === $abtb_validator->validate( $abtb_attrs )['valid'], 'Generated label validation must count Unicode code points' );
		abtb_assert( str_repeat( $abtb_char, min( 120, $abtb_length ) ) === ab_test_block_sanitize_experiment_attributes( $abtb_attrs )['experimentLabel'], 'Rendered labels must match the editor limit' );
	}
}

$abtb_content = '<!-- wp:abtest-block/test ' . wp_json_encode( $abtb_config ) . ' -->'
	. '<!-- wp:abtest-block/variant --><div class="wp-block-abtest-block-variant" data-abtest-variant="a" data-variant-label="Variant A">First</div><!-- /wp:abtest-block/variant -->'
	. '<!-- wp:abtest-block/variant {"variantKey":"b","variantLabel":"Variant B"} --><div class="wp-block-abtest-block-variant" data-abtest-variant="b" data-variant-label="Variant B">Second</div><!-- /wp:abtest-block/variant -->'
	. '<!-- /wp:abtest-block/test -->';
$abtb_post_id = wp_insert_post( array( 'post_title' => 'A/B regression tests', 'post_status' => 'publish', 'post_content' => wp_slash( $abtb_content ) ) );
abtb_assert( $abtb_post_id > 0, 'Failed to create post' );
try {
	wp_set_current_user( 0 );
	$abtb_id = $abtb_config['blockInstanceId'];
	$abtb_exp = $abtb_config['experimentId'];
	$abtb_base = array(
		'postId' => $abtb_post_id,
		'blockInstanceId' => $abtb_id,
		'experimentId' => $abtb_exp,
		'variantCount' => 2,
		'evaluationWindowDays' => 7,
	);
	$abtb_rules = $abtb_base + array(
		'metric' => 'ctr',
		'minimumActiveDays' => 3,
		'minimumImpressionsPerVariant' => 2,
		'minimumClicksPerVariant' => 0,
		'lockWinnerAfterSelection' => true,
	);
	$abtb_event = $abtb_base + array(
		'eventType' => 'impression',
		'variant' => 'a',
		'timestamp' => 1,
		'publicWriteToken' => ab_test_block_create_public_write_token( $abtb_post_id, $abtb_id, $abtb_exp, 'a' ),
	);
	$abtb_render_count = 0;
	$abtb_filter = static function( $html ) use ( &$abtb_render_count ) {
		++$abtb_render_count;
		return $html;
	};
	add_filter( 'render_block_abtest-block/variant', $abtb_filter );
	$abtb_html = do_blocks( $abtb_content );
	remove_filter( 'render_block_abtest-block/variant', $abtb_filter );
	abtb_assert( 1 === $abtb_render_count && false !== strpos( $abtb_html, 'First' ) && false === strpos( $abtb_html, 'Second' ), 'Only the default A child should render once' );
	abtb_assert( 200 !== abtb_request( 'stats', $abtb_base )->get_status(), 'Public reports must be restricted' );
	abtb_assert( 200 !== abtb_request( 'reevaluate', $abtb_rules )->get_status(), 'Visitors cannot change the rules' );
	$abtb_missing_token = $abtb_event;
	unset( $abtb_missing_token['publicWriteToken'] );
	abtb_assert( 401 === abtb_request( 'event', $abtb_missing_token )->get_status(), 'Anonymous events require a token' );
	$abtb_other = array_merge( $abtb_event, array( 'variant' => 'b' ) );
	abtb_assert( 200 !== abtb_request( 'event', $abtb_other )->get_status(), 'Write token must be scoped to the rendered variant' );
	$abtb_other['publicWriteToken'] = ab_test_block_create_public_write_token( $abtb_post_id, $abtb_id, $abtb_exp, 'b' );
	$abtb_preview = abtb_request( 'event', $abtb_event + array( 'preview' => true ) );
	abtb_assert( 200 === $abtb_preview->get_status() && false === $abtb_preview->get_data()['counted'], 'Previews must not count' );
	add_filter( 'ab_test_block_tracking_enabled', '__return_false' );
	abtb_assert( false === abtb_request( 'event', $abtb_event )->get_data()['counted'], 'Disabled tracking must not count' );
	remove_filter( 'ab_test_block_tracking_enabled', '__return_false' );

	foreach ( array( $abtb_event, $abtb_event, $abtb_other, $abtb_other ) as $abtb_row ) {
		$abtb_reply = abtb_request( 'event', $abtb_row );
		abtb_assert( true === $abtb_reply->get_data()['counted'] && ! isset( $abtb_reply->get_data()['stats'] ), 'Event must not disclose reports' );
		abtb_assert( 'no-winner' === $abtb_reply->get_data()['winnerStatus'], 'Both variants must reach the threshold and ties are inconclusive' );
	}
	$abtb_other['eventType'] = 'click';
	$abtb_other['includeImpression'] = true;
	$abtb_reply = abtb_request( 'event', $abtb_other );
	abtb_assert( ! empty( $abtb_reply->get_data()['impressionIncluded'] ) && 'no-winner' === $abtb_reply->get_data()['winnerStatus'], 'Early clicks should include a single view and never decide the test on day one' );
	$abtb_state = ab_test_block_get_winner_state( $abtb_post_id, $abtb_id, 2 );
	abtb_assert( 'minimum-days' === $abtb_state['reasonCode'], 'Require all variants to meet the day threshold' );
	$abtb_early = ab_test_block_get_variant_aggregates( $abtb_post_id, $abtb_id, 2, 7 );
	abtb_assert( 3 === $abtb_early[1]['impressions'] && 1 === $abtb_early[1]['clicks'], 'Count the early click and its impression once' );
	$abtb_attrs = ab_test_block_sanitize_experiment_attributes( $abtb_config );
	$abtb_attrs['postId'] = $abtb_post_id;
	// Use two other UTC dates to exercise the actual database grouping and window cutoff.
	foreach ( array( 1, 2, 8 ) as $abtb_offset ) {
		foreach ( array( 'a' => 5, 'b' => 35 ) as $abtb_key => $abtb_clicks ) {
			foreach ( array( 'impression' => 100, 'click' => $abtb_clicks ) as $abtb_type => $abtb_value ) {
				$abtb_stamp = time() - $abtb_offset * DAY_IN_SECONDS;
				$GLOBALS['wpdb']->insert( ab_test_block_get_stats_table_name(), array(
					'post_id' => $abtb_post_id, 'block_instance_id' => $abtb_id, 'experiment_id' => $abtb_exp,
					'variant_key' => $abtb_key, 'event_type' => $abtb_type, 'event_count' => $abtb_value,
					'event_date' => gmdate( 'Y-m-d', $abtb_stamp ), 'created_at' => gmdate( 'Y-m-d H:i:s', $abtb_stamp ),
					'updated_at' => gmdate( 'Y-m-d H:i:s', $abtb_stamp ),
				) );
			}
		}
	}
	$abtb_attrs['lockWinnerAfterSelection'] = false;
	list( $abtb_candidate ) = ab_test_block_refresh_winner( $abtb_attrs );
	abtb_assert( 'candidate' === $abtb_candidate['status'] && 'b' === $abtb_candidate['winner'], 'Separated intervals should identify B' );
	abtb_assert( 'a' === ab_test_block_resolve_front_assignment( $abtb_attrs, $abtb_post_id, $abtb_candidate )['variant'], 'A candidate must leave the configured 100/0 split intact' );
	$abtb_attrs['lockWinnerAfterSelection'] = true;
	abtb_assert( 'a' === ab_test_block_resolve_front_assignment( $abtb_attrs, $abtb_post_id, $abtb_candidate )['variant'], 'A stored candidate is never a lock' );
	$abtb_reply = abtb_request( 'event', $abtb_event );
	abtb_assert( 'winner-locked' === $abtb_reply->get_data()['winnerStatus'] && 'b' === $abtb_reply->get_data()['winner'], 'Saved rules should lock a qualified winner' );
	$abtb_state = ab_test_block_get_winner_state( $abtb_post_id, $abtb_id, 2 );
	abtb_assert( 'b' === ab_test_block_resolve_front_assignment( $abtb_attrs, $abtb_post_id, $abtb_state )['variant'], 'Automatic winner must be delivered' );
	$abtb_attrs['winnerMode'] = 'manual';
	$abtb_attrs['manualWinner'] = 'a';
	abtb_assert( 'a' === ab_test_block_resolve_front_assignment( $abtb_attrs, $abtb_post_id, $abtb_state )['variant'], 'Manual must override an old lock' );
	$abtb_attrs['winnerMode'] = 'off';
	abtb_assert( 'weighted-random' === ab_test_block_resolve_front_assignment( $abtb_attrs, $abtb_post_id, $abtb_state )['source'], 'Off must ignore stale automatic results' );
	$abtb_attrs['stickyScope'] = 'experiment';
	$abtb_attrs['weights'] = array( 'a' => 100, 'b' => 0 );
	$abtb_first = ab_test_block_resolve_front_assignment( $abtb_attrs, $abtb_post_id, $abtb_state );
	$abtb_attrs['weights'] = array( 'a' => 0, 'b' => 100 );
	abtb_assert( $abtb_first['variant'] === ab_test_block_resolve_front_assignment( $abtb_attrs, $abtb_post_id, $abtb_state )['variant'], 'Shared placements must agree before the first cookie' );
	$abtb_public = rest_do_request( '/wp/v2/posts/' . $abtb_post_id );
	abtb_assert( ! isset( $abtb_public->get_data()['meta'][ AB_TEST_BLOCK_WINNER_META_KEY ] ), 'Public post meta must not expose the private report' );

	wp_set_current_user( get_users( array( 'role' => 'administrator', 'number' => 1, 'fields' => 'ID' ) )[0] );
	abtb_verify_report_access( $abtb_config, $abtb_rules, $abtb_event );
	$abtb_stats = abtb_request( 'stats', $abtb_base );
	abtb_assert( 203 === $abtb_stats->get_data()['instance']['variants'][0]['impressions'] && abs( 71 / 203 - $abtb_stats->get_data()['instance']['variants'][1]['ctr'] ) < 0.000001, 'Stats should use the server date and correct CTR' );
	$abtb_report = $abtb_stats->get_data()['report'];
	abtb_assert( 6 === count( $abtb_report['daily'] ) && 3 === $abtb_report['intervals'][0]['activeDays'] && $abtb_report['intervals'][0]['upper'] < $abtb_report['intervals'][1]['lower'], 'Private trend, UTC cutoff and interval separation' );
	abtb_assert( 409 === abtb_request( 'reevaluate', array_merge( $abtb_rules, array( 'minimumActiveDays' => 1 ) ) )->get_status(), 'A request cannot lower the saved day minimum' );
	$abtb_check = abtb_request( 'reevaluate', $abtb_rules );
	abtb_assert( 200 === $abtb_check->get_status() && 'b' === $abtb_check->get_data()['winner'], 'Editor re-evaluation failed ' . wp_json_encode( $abtb_check->get_data() ) );
	abtb_assert( 200 === abtb_request( 'stats', array_map( 'strval', $abtb_base ) )->get_status(), 'Numeric query strings should work' );
	$abtb_empty = abtb_request( 'stats', array_merge( $abtb_base, array( 'blockInstanceId' => 'empty051' ) ) );
	abtb_assert( 200 === $abtb_empty->get_status() && 0 === $abtb_empty->get_data()['instance']['variants'][0]['impressions'], 'No views in an unused placement' );
	$abtb_bad = ab_test_block_format_aggregates( array(
		array( 'variant_key' => 'a', 'clicks' => 3, 'impressions' => 2, 'active_days' => 3 ),
		array( 'variant_key' => 'b', 'clicks' => 2, 'impressions' => 100, 'active_days' => 3 ),
	), 2 );
	abtb_assert( null === $abtb_bad[0]['ctr'] && 'invalid-data' === ab_test_block_evaluate_winner( $abtb_bad, $abtb_rules )['reasonCode'], 'Do not report 150% CTR or lock a winner' );
	$abtb_close = ab_test_block_format_aggregates( array(
		array( 'variant_key' => 'a', 'clicks' => 5, 'impressions' => 100, 'active_days' => 3 ),
		array( 'variant_key' => 'b', 'clicks' => 6, 'impressions' => 100, 'active_days' => 3 ),
	), 2 );
	abtb_assert( 'overlap' === ab_test_block_evaluate_winner( $abtb_close, $abtb_rules )['reasonCode'], 'One extra click must not decide a close test' );
	$abtb_interval = ab_test_block_rate_interval( $abtb_close[0], 2 );
	abtb_assert( $abtb_interval['lower'] > 0.019 && $abtb_interval['lower'] < 0.021 && $abtb_interval['upper'] < 0.128 && $abtb_interval['upper'] > 0.12, 'Wilson limits for five clicks in 100 views' );
	$abtb_close[1] = array_merge( $abtb_close[1], array( 'clicks' => 5, 'ctr' => 0.05 ) );
	abtb_assert( 'tie' === ab_test_block_evaluate_winner( $abtb_close, $abtb_rules )['reasonCode'], 'Equal rates remain undecided' );
	$abtb_abc_rules = array_merge( $abtb_rules, array( 'variantCount' => 3 ) );
	$abtb_close[] = array( 'variant' => 'c', 'clicks' => 90, 'impressions' => 100, 'activeDays' => 3, 'ctr' => 0.9 );
	abtb_assert( 'c' === ab_test_block_evaluate_winner( $abtb_close, $abtb_abc_rules )['winner'], 'C must clear both other intervals' );
	$abtb_close[1]['activeDays'] = 2;
	abtb_assert( 'minimum-days' === ab_test_block_evaluate_winner( $abtb_close, $abtb_abc_rules )['reasonCode'], 'Require the configured days on every arm' );
	$abtb_rules['minimumImpressionsPerVariant'] = 1;
	abtb_assert( 409 === abtb_request( 'reevaluate', $abtb_rules )->get_status(), 'Unsaved settings must not replace saved winner rules' );
	$schedule = array( 'startUTC' => '2026-12-20T10:00', 'endUTC' => '2026-12-20T10:15' );
	$start = strtotime( '2026-12-20 10:00 UTC' );
	abtb_assert( 'scheduled' === ab_test_block_run_status( $schedule, $start - 1 ), 'Scheduled before start' );
	abtb_assert( 'running' === ab_test_block_run_status( $schedule, $start ), 'Start boundary' );
	abtb_assert( 'ended' === ab_test_block_run_status( $schedule, $start + 900 ), 'End boundary' );
	abtb_assert( 'invalid' === ab_test_block_schedule_value( '2025-02-29T00:00' ), 'Impossible date' );
	abtb_assert( 'paused' === ab_test_block_run_status( array( 'endUTC' => 'invalid' ) ), 'Invalid schedule' );
	$update_run = static function( $attributes ) use ( $abtb_post_id, $abtb_config, $abtb_content ) {
		$markup = str_replace( wp_json_encode( $abtb_config ), wp_json_encode( $attributes + $abtb_config ), $abtb_content );
		wp_update_post( array( 'ID' => $abtb_post_id, 'post_content' => wp_slash( $markup ) ) );
	};
	$update_run( array( 'runState' => 'paused' ) );
	abtb_assert( ! abtb_request( 'event', $abtb_event )->get_data()['counted'], 'Paused tabs cannot submit' );
	$update_run( array( 'frontRenderMode' => 'cache', 'goalKey' => 'signup', 'winnerMode' => 'off' ) );
	wp_set_current_user( 0 );
	abtb_assert( 200 !== abtb_request( 'experiments', array( 'before' => 0 ) )->get_status(), 'No dashboard for visitors' );
	$assignment = array(
		'postId' => $abtb_post_id, 'blockInstanceId' => $abtb_id, 'experimentId' => $abtb_exp,
		'revision' => ab_test_block_cache_revision( $abtb_post_id ),
	);
	$response = abtb_request( 'assign', $assignment );
	abtb_assert( 200 === $response->get_status() && 'a' === $response->get_data()['variant'] && ! empty( $response->get_data()['publicWriteToken'] ), 'Live assignment for shared pages' );
	$preview = abtb_request( 'assign', $assignment + array( 'preview' => 'b' ) )->get_data();
	abtb_assert( 'b' === $preview['variant'] && ! $preview['tracking'] && ! isset( $preview['publicWriteToken'] ), 'Uncounted cached preview' );
	$bad = array_merge( $assignment, array( 'revision' => '0123456789abcdef' ) );
	abtb_assert( 409 === abtb_request( 'assign', $bad )->get_status(), 'Stale public HTML' );
	$goal = array_merge( $abtb_event, array( 'eventType' => 'conversion', 'goalKey' => 'other' ) );
	abtb_assert( ! abtb_request( 'event', $goal )->get_data()['counted'], 'Mismatched goal must not count' );
	$goal['goalKey'] = 'signup';
	$goal['conversionId'] = str_repeat( 'a', 32 );
	abtb_assert( 400 === abtb_request( 'event', array_merge( $goal, array( 'conversionId' => 'bad' ) ) )->get_status(), 'Validate receipt identifiers' );
	abtb_assert( abtb_request( 'event', $goal )->get_data()['counted'], 'Matching conversion counts' );
	$again = abtb_request( 'event', $goal )->get_data();
	abtb_assert( $again['accepted'] && ! $again['counted'], 'Lost acknowledgement must not count twice' );
	add_filter( 'ab_test_block_tracking_enabled', '__return_false' );
	abtb_assert( ! abtb_request( 'assign', $assignment )->get_data()['tracking'], 'Consent required in cache mode' );
	abtb_assert( ! abtb_request( 'event', $goal )->get_data()['counted'], 'Disabled conversions' );
	remove_filter( 'ab_test_block_tracking_enabled', '__return_false' );
	wp_set_current_user( 1 );
	$report = abtb_request( 'stats', $abtb_base )->get_data()['report'];
	abtb_assert( 1 === array_sum( array_column( $report['daily'], 'conversions' ) ) && 'signup' === $report['goalKey'], 'Conversions on editor report' );
	$lookup = static function() use ( $abtb_post_id ) {
		$result = abtb_request( 'experiments', array( 'before' => 0 ) )->get_data();
		foreach ( $result['runs'] as $run ) {
			if ( $abtb_post_id === $run['postId'] ) {
				return $run;
			}
		}
		throw new RuntimeException( 'Missing dashboard item' );
	};
	$live_run = $lookup();
	abtb_assert( 'running' === $live_run['status'] && 1 === $live_run['variants'][0]['conversions'], 'Dashboard counts' );
	wp_update_post( array( 'ID' => $abtb_post_id, 'post_content' => '<!-- wp:paragraph --><p>Final</p><!-- /wp:paragraph -->' ) );
	$archive = $lookup();
	abtb_assert( 'archived' === $archive['status'] && $archive['variants'] === $live_run['variants'], 'Archive after save preserves counts' );
	abtb_assert( 200 !== abtb_request( 'event', $goal )->get_status(), 'Retired experiment rejects writes' );
	// One arm leads on clicks and the other on the saved completion goal.
	$update_run( array(
		'automaticMetric' => 'conversion', 'goalKey' => 'signup', 'minimumConversionsPerVariant' => 1,
		'minimumActiveDays' => 1, 'trackClicks' => false, 'lockWinnerAfterSelection' => false,
	) );
	$db = $GLOBALS['wpdb'];
	$db->delete( ab_test_block_get_stats_table_name(), array( 'post_id' => $abtb_post_id ) );
	foreach ( array( 'a' => array( 900, 4 ), 'b' => array( 300, 180 ) ) as $key => $numbers ) {
		foreach ( array( 'impression' => 1000, 'click' => $numbers[0], 'conversion' => $numbers[1] ) as $event => $amount ) {
			$db->insert( ab_test_block_get_stats_table_name(), array(
				'post_id' => $abtb_post_id, 'block_instance_id' => $abtb_id, 'experiment_id' => $abtb_exp,
				'variant_key' => $key, 'event_type' => $event, 'event_count' => $amount, 'event_date' => gmdate( 'Y-m-d' ),
				'created_at' => gmdate( 'Y-m-d H:i:s' ), 'updated_at' => gmdate( 'Y-m-d H:i:s' ),
			) );
		}
	}
	$by_goal = array_merge( $abtb_rules, array(
		'metric' => 'conversion', 'minimumImpressionsPerVariant' => 2, 'minimumConversionsPerVariant' => 1,
		'minimumActiveDays' => 1, 'lockWinnerAfterSelection' => false,
	) );
	$goal_reply = abtb_request( 'reevaluate', $by_goal )->get_data();
	abtb_assert( 'conversion' === $goal_reply['metric'] && 'b' === $goal_reply['winner'], 'Conversion leader should win with clicks disabled' );
	abtb_assert( 0.01 > $goal_reply['stats']['report']['intervals'][0]['lower'] && 0.1 < $goal_reply['stats']['report']['intervals'][1]['lower'], 'Intervals use conversion counts' );
	abtb_assert( 409 === abtb_request( 'reevaluate', array_merge( $by_goal, array( 'metric' => 'ctr' ) ) )->get_status(), 'Reject unsaved metric' );
	abtb_assert( 409 === abtb_request( 'reevaluate', array_merge( $by_goal, array( 'minimumConversionsPerVariant' => 0 ) ) )->get_status(), 'Reject changed conversion threshold' );
	$compare = ab_test_block_get_post_experiment_attributes( $abtb_post_id, $abtb_exp, $abtb_id );
	$compare['automaticMetric'] = 'ctr';
	abtb_assert( 'a' === ab_test_block_evaluate_winner( $goal_reply['variants'], $compare )['winner'], 'Same data must still favor A by CTR' );
	$compare['automaticMetric'] = 'conversion';
	$compare['minimumConversionsPerVariant'] = 5;
	abtb_assert( 'thresholds-not-met' === ab_test_block_evaluate_winner( $goal_reply['variants'], $compare )['reasonCode'], 'Require enough conversions on every arm' );
	$goal_reply['variants'][0]['conversions'] = 1001;
	abtb_assert( 'invalid-data' === ab_test_block_evaluate_winner( $goal_reply['variants'], $compare )['reasonCode'], 'Never accept more conversions than views' );
	$ratio = array( 'a' => 50, 'b' => 50 );
	$compare['weights'] = $ratio;
	$compare['minimumConversionsPerVariant'] = 1;
	$sample = $goal_reply['variants'];
	$sample[0]['conversions'] = 4;
	$sample[0]['randomized'] = 150;
	$sample[1]['randomized'] = 10;
	abtb_assert( 'allocation' === ab_test_block_evaluate_winner( $sample, $compare )['reasonCode'], 'Hold a strong candidate when traffic is biased' );
	$sample[0]['randomized'] = 10;
	abtb_assert( 'b' === ab_test_block_evaluate_winner( $sample, $compare )['winner'], 'Balanced traffic permits an automatic decision' );
	$sample[1]['randomized'] = 1;
	$sample[0]['randomized'] = 1;
	abtb_assert( 'pending' === ab_test_block_allocation( $sample, $compare )['status'], 'Insufficient expected counts' );
	$abc = array( array( 'variant'=>'a', 'randomized'=>100 ), array( 'variant'=>'b', 'randomized'=>60 ), array( 'variant'=>'c', 'randomized'=>40 ) );
	abtb_assert( 'balanced' === ab_test_block_allocation( $abc, array( 'weights'=>array( 'a'=>50,'b'=>30,'c'=>20 ) ) )['status'], 'Respect uneven three-way shares' );
	abtb_assert( 'mismatch' === ab_test_block_allocation( $abc, array( 'weights'=>array( 'a'=>34,'b'=>33,'c'=>33 ) ) )['status'], 'Three-way mismatch' );
	$update_run( array( 'weights' => $ratio ) );
	$random = array_merge( $abtb_event, array( 'source' => 'weighted-random' ) );
	abtb_assert( abtb_request( 'event', $random )->get_data()['counted'], 'Count new random exposure' );
	abtb_request( 'event', array_merge( $random, array( 'source' => 'sticky' ) ) );
	abtb_request( 'event', array_merge( $random, array( 'source' => 'manual-winner' ) ) );
	$checked = abtb_request( 'stats', $abtb_base )->get_data()['report']['allocation'];
	abtb_assert( 1 === $checked['samples'][0]['observed'], 'Sticky and winner traffic do not bias the sample' );
	$update_run( array( 'weights'=>array( 'a'=>70, 'b'=>30 ) ) );
	$checked = abtb_request( 'stats', $abtb_base )->get_data()['report']['allocation'];
	abtb_assert( 0 === $checked['samples'][0]['observed'], 'Do not mix different target ratios' );
	$audience = array(
		'frontRenderMode' => 'cache', 'deviceTarget' => 'mobile', 'loginTarget' => 'guest',
		'utmSource' => 'campaign', 'referrerHost' => 'shop.example.org', 'winnerMode' => 'manual', 'manualWinner' => 'b',
	);
	$update_run( $audience );
	$assignment['revision'] = ab_test_block_cache_revision( $abtb_post_id );
	$assignment['referrerHost'] = 'shop.example.org';
	$assignment['utmSource'] = 'campaign';
	$agent = $_SERVER['HTTP_USER_AGENT'] ?? '';
	$_SERVER['HTTP_USER_AGENT'] = 'Mobile';
	$excluded = abtb_request( 'assign', $assignment )->get_data();
	abtb_assert( 'a' === $excluded['variant'] && ! $excluded['tracking'] && empty( $excluded['publicWriteToken'] ), 'Signed-in users excluded' );
	wp_set_current_user( 0 );
	$included = abtb_request( 'assign', $assignment )->get_data();
	abtb_assert( 'b' === $included['variant'] && $included['tracking'], 'Include matching visitors' );
	foreach ( array( 'utmSource', 'referrerHost' ) as $key ) {
		$miss = abtb_request( 'assign', array_merge( $assignment, array( $key => 'elsewhere' ) ) )->get_data();
		abtb_assert( ! $miss['tracking'] && 'a' === $miss['variant'], 'All targeting conditions apply' );
	}
	$_SERVER['HTTP_USER_AGENT'] = 'Desktop';
	abtb_assert( ! abtb_request( 'assign', $assignment )->get_data()['tracking'], 'Wrong device excluded' );
	$_SERVER['HTTP_USER_AGENT'] = $agent;
	wp_set_current_user( 1 );
	$targeted = $lookup();
	wp_update_post( array( 'ID' => $abtb_post_id, 'post_content' => '<!-- wp:paragraph --><p>Final</p><!-- /wp:paragraph -->' ) );
	$previous = $lookup();
	abtb_assert( 'archived' === $previous['status'], 'Previous audience in history' );
	foreach ( array( 'deviceTarget', 'loginTarget', 'utmSource', 'referrerHost' ) as $key ) {
		abtb_assert( $targeted[ $key ] === $audience[ $key ] && $previous[ $key ] === $targeted[ $key ], 'Keep audience on archive' );
	}
	if ( in_array( 'contracts', $args ?? array(), true ) ) {
		WP_CLI::line( 'ABTB_RESPONSES ' . wp_json_encode( $abtb_responses ) );
	}
	WP_CLI::success( 'Rendering, privacy, authorization, counters, thresholds, ties, automatic and manual decisions passed.' );
} finally {
	wp_set_current_user( $abtb_original_user );
	wp_delete_post( $abtb_post_id, true );
	$GLOBALS['wpdb']->delete( ab_test_block_get_stats_table_name(), array( 'post_id' => $abtb_post_id ) );
}
