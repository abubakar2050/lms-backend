import AccessGrant from '../models/AccessGrant.js';

/**
 * Check if a user has access to course content via access grants
 * @param {String} userId - User ID
 * @param {String} courseId - Course ID
 * @param {String} partId - Optional Part ID
 * @param {String} topicId - Optional Topic ID
 * @param {String} chapterId - Optional Chapter ID
 * @returns {Boolean} - True if user has access, false otherwise
 */
export const checkAccessGrant = async (userId, courseId, partId = null, topicId = null, chapterId = null) => {
  try {
    const now = new Date();
    
    // Find all grants for this user and course
    const grants = await AccessGrant.find({ 
      user: userId,
      course: courseId
    });

    if (!grants || grants.length === 0) {
      return false;
    }

    // Filter grants that haven't expired
    const activeGrants = grants.filter(g => !g.expiresAt || g.expiresAt > now);

    // Check if user has course-level access
    const hasCourseAccess = activeGrants.some(g => g.level === 'course');
    if (hasCourseAccess) {
      return true;
    }

    // Check for specific part/topic/chapter access
    if (chapterId) {
      // Check chapter-level grant
      const hasChapterAccess = activeGrants.some(g => 
        g.level === 'chapter' && 
        g.chapter?.toString() === chapterId.toString()
      );
      if (hasChapterAccess) return true;

      // Check topic-level grant (grants access to all chapters in topic)
      if (topicId) {
        const hasTopicAccess = activeGrants.some(g => 
          g.level === 'topic' && 
          g.topic?.toString() === topicId.toString()
        );
        if (hasTopicAccess) return true;
      }

      // Check part-level grant (grants access to all content in part)
      if (partId) {
        const hasPartAccess = activeGrants.some(g => 
          g.level === 'part' && 
          g.part?.toString() === partId.toString()
        );
        if (hasPartAccess) return true;
      }
    }

    if (topicId) {
      // Check topic-level grant
      const hasTopicAccess = activeGrants.some(g => 
        g.level === 'topic' && 
        g.topic?.toString() === topicId.toString()
      );
      if (hasTopicAccess) return true;

      // Check part-level grant
      if (partId) {
        const hasPartAccess = activeGrants.some(g => 
          g.level === 'part' && 
          g.part?.toString() === partId.toString()
        );
        if (hasPartAccess) return true;
      }
    }

    if (partId) {
      // Check part-level grant
      const hasPartAccess = activeGrants.some(g => 
        g.level === 'part' && 
        g.part?.toString() === partId.toString()
      );
      if (hasPartAccess) return true;
    }

    return false;
  } catch (error) {
    console.error('Error checking access grant:', error);
    return false;
  }
};




