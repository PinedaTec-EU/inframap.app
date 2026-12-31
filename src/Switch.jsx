import React from 'react';

export function Switch({children,className='',...inputProps}) {
  return <label className={`switch ${className}`}>
    <span className="switch-control">
      <input {...inputProps} type="checkbox" role="switch"/>
      <span className="switch-track" aria-hidden="true"/>
    </span>
    <span>{children}</span>
  </label>;
}
