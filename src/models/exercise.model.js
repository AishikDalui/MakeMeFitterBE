const db = require('../config/database');

class ExerciseModel {
  /**
   * Search exercises with optional filters
   * @param {Object} filters - { search, muscle, equipment, isUnilateral, page, limit }
   */
  static async search({ search, muscle, equipment, isUnilateral, page = 1, limit = 20 }) {
    const conditions = [];
    const values = [];
    let idx = 1;

    // Full-text search on exercise name
    if (search && search.trim()) {
      // Use both full-text search and ILIKE for partial matching
      conditions.push(
        `(to_tsvector('english', name) @@ plainto_tsquery('english', $${idx}) OR name ILIKE $${idx + 1})`
      );
      values.push(search.trim());
      values.push(`%${search.trim()}%`);
      idx += 2;
    }

    // Filter by primary muscle group
    if (muscle && muscle.trim()) {
      conditions.push(`primary_muscle_group = $${idx}`);
      values.push(muscle.trim().toLowerCase());
      idx++;
    }

    // Filter by equipment type
    if (equipment && equipment.trim()) {
      conditions.push(`equipment_type = $${idx}`);
      values.push(equipment.trim().toLowerCase());
      idx++;
    }

    // Filter by unilateral
    if (isUnilateral !== undefined && isUnilateral !== null) {
      conditions.push(`is_unilateral = $${idx}`);
      values.push(isUnilateral);
      idx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Count total matching results
    const countQuery = `SELECT COUNT(*) FROM exercises ${whereClause}`;
    const countResult = await db.query(countQuery, values);
    const total = parseInt(countResult.rows[0].count, 10);

    // Paginated results
    const offset = (page - 1) * limit;
    const dataQuery = `
      SELECT id, name, equipment_type, primary_muscle_group, secondary_muscle_groups, is_unilateral, created_at
      FROM exercises
      ${whereClause}
      ORDER BY name ASC
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
    values.push(limit, offset);

    const dataResult = await db.query(dataQuery, values);

    return {
      exercises: dataResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get a single exercise by ID
   */
  static async findById(id) {
    const result = await db.query(
      `SELECT id, name, equipment_type, primary_muscle_group, secondary_muscle_groups, is_unilateral, created_at
       FROM exercises WHERE id = $1`,
      [id]
    );
    return result.rows[0] || null;
  }

  /**
   * Get all distinct muscle groups
   */
  static async getMuscleGroups() {
    const result = await db.query(
      `SELECT DISTINCT primary_muscle_group FROM exercises ORDER BY primary_muscle_group ASC`
    );
    return result.rows.map((r) => r.primary_muscle_group);
  }

  /**
   * Get all distinct equipment types
   */
  static async getEquipmentTypes() {
    const result = await db.query(
      `SELECT DISTINCT equipment_type FROM exercises WHERE equipment_type IS NOT NULL ORDER BY equipment_type ASC`
    );
    return result.rows.map((r) => r.equipment_type);
  }
}

module.exports = { ExerciseModel };
