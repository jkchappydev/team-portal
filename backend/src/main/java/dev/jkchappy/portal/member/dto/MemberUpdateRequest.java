package dev.jkchappy.portal.member.dto;

import jakarta.validation.constraints.Size;
import dev.jkchappy.portal.member.JobRank;

// phone, extension: null이면 그대로, 빈 문자열은 거부 (필수 값)
// team: null이면 그대로, 빈 문자열은 팀 없이 부서 직속 (예: 상무)
// subTeam: null이면 그대로, 빈 문자열이면 하위 팀 없음 (하위 팀이 없는 팀도 있어 선택 값)
public record MemberUpdateRequest(@Size(max = 50) String name, Boolean active, @Size(max = 100) String department, JobRank jobRank,
  @Size(max = 20) String phone, @Size(max = 10) String extension, @Size(max = 50) String team, @Size(max = 50) String subTeam) {
  public MemberUpdateRequest(String name, Boolean active, String department, JobRank jobRank, String phone, String extension, String team) {
    this(name, active, department, jobRank, phone, extension, team, null);
  }
  public MemberUpdateRequest(String name, Boolean active) { this(name, active, null, null, null, null, null, null); }
  public MemberUpdateRequest(String name, Boolean active, String department, JobRank jobRank) { this(name, active, department, jobRank, null, null, null, null); }
  public MemberUpdateRequest(String name, Boolean active, String department, JobRank jobRank, String phone) {
    this(name, active, department, jobRank, phone, null, null, null);
  }
  public MemberUpdateRequest(String name, Boolean active, String department, JobRank jobRank, String phone, String extension) {
    this(name, active, department, jobRank, phone, extension, null, null);
  }
}
