package com.campusdash.infrastructure.persistence;

import com.campusdash.domain.errand.ports.FollowerGatePort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class JdbcFollowerGateAdapter implements FollowerGatePort {

    private final JdbcTemplate jdbc;

    public JdbcFollowerGateAdapter(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void saveMinFollowers(long errandId, int minFollowers) {
        jdbc.update("INSERT INTO campaign_requirement (errand_id, min_followers) VALUES (?, ?)", errandId, minFollowers);
    }

    @Override
    public int minFollowersOf(long errandId) {
        List<Integer> list = jdbc.queryForList(
                "SELECT min_followers FROM campaign_requirement WHERE errand_id = ?", Integer.class, errandId);
        return list.isEmpty() ? 0 : list.get(0);
    }

    @Override
    public int followersOf(long userId) {
        List<Integer> list = jdbc.queryForList(
                "SELECT follower_count FROM creator_profile WHERE user_id = ?", Integer.class, userId);
        return list.isEmpty() ? 0 : list.get(0);
    }
}
