package dev.jkchappy.portal.member.dto;

import dev.jkchappy.portal.member.Member;
import dev.jkchappy.portal.member.JobRank;

// developer: 개발자 권한 (DB에서만 지정, 화면에서 권한을 바꿀 수 없음)
// team: 부서 아래 팀 (정하지 않았으면 null), subTeam: 팀 아래 하위 팀 (없으면 null)
public record MemberResponse(Long id, String name, boolean active, boolean admin, String email,
  String department, JobRank jobRank, String phone, String extension, boolean developer, String team, String subTeam) {

  public MemberResponse(Long id, String name, boolean active, boolean admin, String email,
    String department, JobRank jobRank, String phone, String extension, boolean developer, String team) {
    this(id, name, active, admin, email, department, jobRank, phone, extension, developer, team, null);
  }

  public MemberResponse(Long id, String name, boolean active, boolean admin, String email,
    String department, JobRank jobRank, String phone, String extension, boolean developer) {
    this(id, name, active, admin, email, department, jobRank, phone, extension, developer, null);
  }

  public MemberResponse(Long id, String name, boolean active, boolean admin, String email,
    String department, JobRank jobRank, String phone, String extension) {
    this(id, name, active, admin, email, department, jobRank, phone, extension, false, null);
  }

  public MemberResponse(Long id, String name, boolean active, boolean admin, String email, String department, JobRank jobRank) {
    this(id, name, active, admin, email, department, jobRank, null, null, false, null);
  }

  public MemberResponse(Long id, String name, boolean active, boolean admin, String email) {
    this(id, name, active, admin, email, null, null, null, null, false, null);
  }

  public static MemberResponse from(Member member) {
    return from(member, null);
  }

  public static MemberResponse from(Member member, String email) {
    return new MemberResponse(member.getId(), member.getName(), member.isActive(), member.isAdmin(), email,
      member.getDepartment(), member.getJobRank(), member.getPhone(), member.getExtension(), member.isDeveloper(), member.getTeam(),
      member.getSubTeam());
  }
}
