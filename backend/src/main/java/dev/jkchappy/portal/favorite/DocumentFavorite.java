package dev.jkchappy.portal.favorite;

import dev.jkchappy.portal.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

// 팀원이 즐겨찾기에 넣은 페이지와 목록 안 순서
@Entity
@Table(name = "document_favorite")
@IdClass(DocumentFavoriteKey.class)
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class DocumentFavorite extends BaseEntity {

  @Id
  @Column(name = "member_id")
  private Long memberId;

  @Id
  @Column(name = "document_id")
  private Long documentId;

  @Column(name = "sort_order", nullable = false)
  private int sortOrder;

  public static DocumentFavorite of(Long memberId, Long documentId, int sortOrder) {
    DocumentFavorite favorite = new DocumentFavorite();
    favorite.memberId = memberId;
    favorite.documentId = documentId;
    favorite.sortOrder = sortOrder;
    return favorite;
  }

  public void changeOrder(int sortOrder) {
    this.sortOrder = sortOrder;
  }
}
