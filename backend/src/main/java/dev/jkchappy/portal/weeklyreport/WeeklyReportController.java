package dev.jkchappy.portal.weeklyreport;

import dev.jkchappy.portal.common.ApiResponse;
import dev.jkchappy.portal.common.TeamHeader;
import dev.jkchappy.portal.member.CurrentUser;
import dev.jkchappy.portal.member.MemberService;
import dev.jkchappy.portal.member.TeamService;
import dev.jkchappy.portal.weeklyreport.dto.MyWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.MyWeeklyReportHistory;
import dev.jkchappy.portal.weeklyreport.dto.TeamWeeklyReport;
import dev.jkchappy.portal.weeklyreport.dto.WeeklyReportRequest;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/weekly-reports")
@RequiredArgsConstructor
public class WeeklyReportController {

  private final WeeklyReportService weeklyReportService;
  private final TeamService teamService;
  private final MemberService memberService;

  // 한 주의 팀원별 보고 (week: 그 주 월요일), 승인된 팀원만 (현재 사용자 확인으로 대기·비활성 계정은 거절)
  @GetMapping
  public ApiResponse<TeamWeeklyReport> team(@CurrentUser Long userId, @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate week,
    @RequestHeader(value = TeamHeader.NAME, required = false) String team) {
    // 모아보기는 팀 전용: 관리자·개발자는 고른 팀, 그 외는 자기 팀
    String resolved = teamService.resolve(memberService.getActiveMember(userId), TeamHeader.decode(team));
    return ApiResponse.ok(weeklyReportService.findTeam(week, resolved));
  }

  @GetMapping("/me")
  public ApiResponse<MyWeeklyReport> mine(@CurrentUser Long userId,
    @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate week) {
    return ApiResponse.ok(weeklyReportService.findMine(userId, week));
  }

  // 나의 업무: 내가 쓴 주간 업무 목록 (before: 이 주보다 이전만, 없으면 최근부터)
  @GetMapping("/me/history")
  public ApiResponse<MyWeeklyReportHistory> myHistory(@CurrentUser Long userId,
    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate before) {
    return ApiResponse.ok(weeklyReportService.findMyHistory(userId, before));
  }

  @PutMapping("/me")
  public ApiResponse<MyWeeklyReport> save(@CurrentUser Long userId,
    @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate week, @RequestBody WeeklyReportRequest request) {
    return ApiResponse.ok(weeklyReportService.save(userId, week, request));
  }
}
