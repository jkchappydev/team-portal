package dev.jkchappy.portal.document;

import dev.jkchappy.portal.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.DynamicUpdate;

// 공간에 속한 문서 (소프트 삭제)
// 변경된 컬럼만 UPDATE해 제목 수정·삭제와 협업 저장이 서로의 값을 덮어쓰지 않게 함
// 본문(content_state, plain_text)은 크기가 커서 목록 조회 때 함께 읽지 않도록 매핑하지 않음 (DocumentRepository의 본문 전용 쿼리로만 다룸)
@Entity
@Table(name = "document")
@DynamicUpdate
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Document extends BaseEntity {

  public static final String DEFAULT_TITLE = "제목 없음";

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  // 본문에서 잘라내 다른 프로젝트에 붙여넣으면 바뀜 (DocumentService.move)
  @Column(name = "space_id", nullable = false)
  private Long spaceId;

  // 상위 페이지 (null이면 프로젝트 최상위)
  @Column(name = "parent_id")
  private Long parentId;

  public void placeUnder(Long parentId) {
    this.parentId = parentId;
  }

  // 다른 프로젝트로 옮김 (하위 페이지도 함께 옮기는 것은 호출한 쪽에서)
  public void moveToSpace(Long spaceId) {
    this.spaceId = spaceId;
  }

  // 페이지, 파일 또는 WBS 항목
  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 10)
  private DocumentKind kind = DocumentKind.PAGE;

  // 파일 항목의 파일 본체 (페이지는 null)
  @Column(name = "attachment_id")
  private Long attachmentId;

  public boolean isFile() {
    return kind == DocumentKind.FILE;
  }

  public boolean isWbs() {
    return kind == DocumentKind.WBS;
  }

  // 본문을 편집하고 하위 항목을 둘 수 있는 페이지인지
  public boolean isPage() {
    return kind == DocumentKind.PAGE;
  }

  // 업로드한 파일 본체 연결
  public void attachFile(Long attachmentId) {
    this.attachmentId = attachmentId;
  }

  // 사이드바에 끌어다 놓은 파일 항목 (제목은 파일 이름, 아이콘은 확장자별 기본 아이콘)
  public static Document createFile(Long spaceId, String fileName, Long createdBy) {
    Document doc = create(spaceId, fileName, createdBy);
    doc.kind = DocumentKind.FILE;
    doc.icon = FileIcons.forName(fileName);
    return doc;
  }

  // 작업 일정표 항목 (기본 아이콘은 표 모양)
  public static Document createWbs(Long spaceId, String title, Long createdBy) {
    Document doc = create(spaceId, title, createdBy);
    doc.kind = DocumentKind.WBS;
    doc.icon = "📊";
    return doc;
  }

  // 같은 상위 페이지 안에서의 표시 순서 (작을수록 위)
  @Column(name = "sort_order", nullable = false)
  private int sortOrder;

  public void changeSortOrder(int sortOrder) {
    this.sortOrder = sortOrder;
  }

  @Column(nullable = false, length = 200)
  private String title;

  // 제목 앞 아이콘: 이모지, att:{첨부 ID}, https 이미지 주소 (null이면 없음)
  @Column(length = 512)
  private String icon;

  // 프로젝트 본문 커버 이미지: att:{첨부 ID}, https 이미지 주소 (null이면 없음)
  @Column(length = 512)
  private String cover;

  @Column(name = "deleted_at")
  private Instant deletedAt;

  // 기본 속성(담당자)을 이미 만들었는지 (DocumentRepository.markPropertiesInitialized로만 바꿈)
  @Column(name = "properties_initialized", nullable = false)
  private boolean propertiesInitialized;

  public static Document create(Long spaceId, String title, Long createdBy) {
    Document doc = new Document();
    doc.spaceId = spaceId;
    doc.title = title;
    doc.recordCreated(createdBy);
    return doc;
  }

  // 페이지 복제본: 아이콘을 복사하고 만든 사람은 복제한 사용자 (위치는 호출한 쪽에서 지정, 본문은 저장한 뒤 DocumentRepository.copyContent로 복사)
  public static Document copyOf(Document source, String title, Long createdBy) {
    Document doc = create(source.spaceId, title, createdBy);
    doc.icon = source.icon;
    return doc;
  }

  // 제목 수정 시 수정자와 수정 시각 갱신
  public void rename(String title, Long userId) {
    this.title = title;
    recordUpdated(userId);
  }

  // 아이콘 변경 시 수정자와 수정 시각 갱신
  public void changeIcon(String icon, Long userId) {
    this.icon = icon;
    recordUpdated(userId);
  }

  // 프로젝트 이름 변경에 맞춘 본문 페이지 제목 동기화 (수정자는 유지)
  public void changeTitle(String title) {
    this.title = title;
    keepModified();
  }

  // 커버 변경 시 수정자와 수정 시각 갱신
  public void changeCover(String cover, Long userId) {
    this.cover = cover;
    recordUpdated(userId);
  }

  // WBS 작업 변경 시 수정자와 수정 시각만 갱신
  public void touch(Long userId) {
    recordUpdated(userId);
  }

  public boolean isDeleted() {
    return deletedAt != null;
  }

  public void softDelete() {
    this.deletedAt = Instant.now();
  }

  public void restore() {
    this.deletedAt = null;
  }
}
