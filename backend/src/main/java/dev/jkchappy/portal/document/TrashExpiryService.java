package dev.jkchappy.portal.document;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
import dev.jkchappy.portal.form.FormTemplateRepository;
import dev.jkchappy.portal.form.FormTemplateService;
import dev.jkchappy.portal.space.SpaceRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.function.Consumer;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Limit;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

// 보관 기간이 지난 휴지통 항목 자동 영구 삭제
@Slf4j
@Service
@RequiredArgsConstructor
public class TrashExpiryService {

  // 종류별 하루 처리 상한 (남은 항목은 다음 날 처리)
  static final int BATCH_LIMIT = 500;

  private final DocumentRepository documentRepository;
  private final SpaceRepository spaceRepository;
  private final FormTemplateRepository formRepository;
  private final TrashService trashService;
  private final FormTemplateService formService;
  private final Clock clock;

  // 매일 새벽 4시 (항목마다 따로 커밋해 하나가 실패해도 나머지는 계속 처리)
  @Scheduled(cron = "0 0 4 * * *", zone = "Asia/Seoul")
  public void purgeExpired() {
    Instant cutoff = TrashRetention.expiredBefore(clock.instant());
    if (cutoff == null) {
      return;
    }
    Limit limit = Limit.of(BATCH_LIMIT);
    int spaces = purgeEach("space", spaceRepository.findExpiredTrashIds(cutoff, limit), trashService::purgeSpace);
    int documents = purgeEach("document", documentRepository.findExpiredTrashIds(cutoff, limit), trashService::purgeDocument);
    int forms = purgeEach("form", formRepository.findExpiredTrashIds(cutoff, limit), formService::purge);
    if (spaces + documents + forms > 0) {
      log.info("보관 기간이 지난 휴지통 항목 영구 삭제: 최상위 {}건, 페이지 {}건, 공유 보관함 파일 {}건", spaces, documents, forms);
    }
  }

  private int purgeEach(String kind, List<Long> ids, Consumer<Long> purge) {
    int purged = 0;
    for (Long id : ids) {
      try {
        purge.accept(id);
        purged++;
      } catch (BusinessException e) {
        // 상위 페이지와 함께 이미 지워진 하위 페이지는 정상, 그 밖(그사이 복원 등)은 건너뜀
        if (e.getErrorCode() != ErrorCode.NOT_FOUND) {
          log.info("휴지통 자동 삭제 건너뜀: kind={}, id={}, 이유={}", kind, id, e.getMessage());
        }
      } catch (RuntimeException e) {
        log.warn("휴지통 자동 삭제 실패: kind={}, id={}", kind, id, e);
      }
    }
    return purged;
  }
}
