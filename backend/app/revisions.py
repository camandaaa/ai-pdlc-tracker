from sqlalchemy import update
from sqlmodel import Session
from app.models import ProjectVersion


class ConflictError(ValueError):
    pass


def revision(session: Session, project_id: int) -> int:
    row = session.get(ProjectVersion, project_id)
    if row is None:
        row = ProjectVersion(project_id=project_id)
        session.add(row)
        session.flush()
    return row.revision


def bump(session: Session, project_id: int, expected: int) -> int:
    result = session.execute(
        update(ProjectVersion).where(ProjectVersion.project_id == project_id, ProjectVersion.revision == expected)
        .values(revision=expected + 1).execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        session.rollback()
        raise ConflictError("Проект изменился. Обновите страницу и пересчитайте предложение.")
    session.expire_all()
    return expected + 1
