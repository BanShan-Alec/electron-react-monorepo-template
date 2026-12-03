import { ArchitectureView } from './components/ArchitectureView';
import { useArchitecture } from './hooks/useArchitecture';

/**
 * 架构说明域入口（feature 唯一公开面）。
 */
function ArchitectureFeature() {
  const { traceDemo, copyText } = useArchitecture();

  return <ArchitectureView traceDemo={traceDemo} onCopyText={copyText} />;
}

export { ArchitectureFeature };
export default ArchitectureFeature;
